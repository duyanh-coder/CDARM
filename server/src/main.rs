//! CDARM Minimalist Signaling & Relay Server (Port 21117).
//! Chuyển tiếp gói tin đã mã hóa E2EE giữa Client và Host khi ở khác mạng LAN.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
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

async fn handle_conn(stream: TcpStream, waiting: WaitingMap) -> Result<(), String> {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    reader
        .read_line(&mut line)
        .await
        .map_err(|e| e.to_string())?;

    let msg: ControlMsg = serde_json::from_str(line.trim()).map_err(|e| e.to_string())?;
    let mut raw_stream = reader.into_inner();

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
            let _ = raw_stream.write_all(format!("{ack}\n").as_bytes()).await;

            if let Ok(mut client_stream) = rx.await {
                let _ = tokio::io::copy_bidirectional(&mut raw_stream, &mut client_stream).await;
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
                    message: "Target host not registered".to_string(),
                })
                .unwrap();
                let _ = raw_stream.write_all(format!("{err}\n").as_bytes()).await;
                return Ok(());
            };
            let ack = serde_json::to_string(&ControlMsg::Status {
                ok: true,
                message: "Paired with host".to_string(),
            })
            .unwrap();
            let _ = raw_stream.write_all(format!("{ack}\n").as_bytes()).await;
            let _ = tx.send(raw_stream);
        }
        ControlMsg::Status { .. } => {}
    }

    Ok(())
}
