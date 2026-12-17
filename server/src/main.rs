//! CDARM Minimalist Signaling & Relay Server (Port 21117).
//! Chuyển tiếp gói tin đã mã hóa E2EE giữa Client và Host khi ở khác mạng LAN.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{oneshot, Mutex};

#[derive(Debug, Deserialize, Serialize)]
#[serde(tag = "action", rename_all = "snake_case")]
enum ControlMsg {
    RegisterHost { device_id: String },
    ConnectToHost { target_id: String },
    Status { ok: bool, message: String },
}

type WaitingMap = Arc<Mutex<HashMap<String, oneshot::Sender<TcpStream>>>>;

/// Đọc đúng 1 dòng kết thúc bằng `\n` mà KHÔNG đọc lố byte của luồng nhị phân phía sau.
async fn read_line_exact(stream: &mut TcpStream) -> Result<String, String> {
    let mut buf = Vec::with_capacity(256);
    let mut byte = [0u8; 1];
    loop {
        let n = stream.read(&mut byte).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Err("EOF before newline".to_string());
        }
        if byte[0] == b'\n' {
            break;
        }
        if buf.len() >= 8192 {
            return Err("Control line too long".to_string());
        }
        buf.push(byte[0]);
    }
    String::from_utf8(buf).map_err(|e| e.to_string())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let bind_addr = std::env::var("CDARM_RELAY_ADDR").unwrap_or_else(|_| "0.0.0.0:21117".to_string());
    let listener = TcpListener::bind(&bind_addr).await?;
    println!("CDARM Relay Server listening on {bind_addr}");

    let waiting: WaitingMap = Arc::new(Mutex::new(HashMap::new()));

    loop {
        let (stream, peer_addr) = listener.accept().await?;
        let waiting_c = Arc::clone(&waiting);
        tokio::spawn(async move {
            if let Err(err) = handle_conn(stream, waiting_c).await {
                eprintln!("Relay session {peer_addr} ended: {err}");
            }
        });
    }
}

async fn handle_conn(mut stream: TcpStream, waiting: WaitingMap) -> Result<(), String> {
    let line = read_line_exact(&mut stream).await?;
    let msg: ControlMsg = serde_json::from_str(line.trim()).map_err(|e| e.to_string())?;

    match msg {
        ControlMsg::RegisterHost { device_id } => {
            let (tx, rx) = oneshot::channel::<TcpStream>();
            {
                let mut map = waiting.lock().await;
                map.insert(device_id.clone(), tx);
            }
            let ack = serde_json::to_string(&ControlMsg::Status {
                ok: true,
                message: format!("Host {device_id} registered"),
            })
            .unwrap();
            stream
                .write_all(format!("{ack}\n").as_bytes())
                .await
                .map_err(|e| e.to_string())?;

            if let Ok(mut client_stream) = rx.await {
                let _ = tokio::io::copy_bidirectional(&mut stream, &mut client_stream).await;
            }
        }
        ControlMsg::ConnectToHost { target_id } => {
            let host_tx = {
                let mut map = waiting.lock().await;
                map.remove(&target_id)
            };
            let Some(tx) = host_tx else {
                let err = serde_json::to_string(&ControlMsg::Status {
                    ok: false,
                    message: "Target host not registered or offline".to_string(),
                })
                .unwrap();
                let _ = stream.write_all(format!("{err}\n").as_bytes()).await;
                return Ok(());
            };
            let ack = serde_json::to_string(&ControlMsg::Status {
                ok: true,
                message: "Paired with host".to_string(),
            })
            .unwrap();
            stream
                .write_all(format!("{ack}\n").as_bytes())
                .await
                .map_err(|e| e.to_string())?;
            let _ = tx.send(stream);
        }
        ControlMsg::Status { .. } => {}
    }

    Ok(())
}
