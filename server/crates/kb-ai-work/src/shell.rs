//! A project's command line run through the shell, in a process group of its own, its standard output and error in
//! one stream. The scan's trial of the commands and the board's checks of a ticket both start their commands here.

use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;

use tokio::process::{Child, Command};

/// What the shell prints, read in pieces of whatever size the pipe gives.
pub struct Output {
    #[cfg(unix)]
    rx: tokio::net::unix::pipe::Receiver,
    #[cfg(not(unix))]
    rx: tokio::sync::mpsc::Receiver<Vec<u8>>,
}

impl Output {
    /// The next piece of output, or `None` when every writer of the pipe has closed it.
    pub async fn next(&mut self) -> Option<Vec<u8>> {
        #[cfg(unix)]
        {
            use tokio::io::AsyncReadExt;
            let mut buf = vec![0u8; 8192];
            match self.rx.read(&mut buf).await {
                Ok(0) | Err(_) => None,
                Ok(n) => {
                    buf.truncate(n);
                    Some(buf)
                }
            }
        }
        #[cfg(not(unix))]
        {
            self.rx.recv().await
        }
    }
}

/// `subprocess.CREATE_NEW_PROCESS_GROUP`
#[cfg(windows)]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

/// Starts `cmd` through `/bin/sh -c` (`cmd /C` on Windows) in `cwd`, with `env` as its whole environment, no input and
/// the leader of a process group of its own. The child is killed when it is dropped.
///
/// # Errors
/// The shell could not be started (the folder is not there, no process can be made).
pub fn start(cmd: &str, cwd: &Path, env: &HashMap<String, String>) -> std::io::Result<(Child, Output)> {
    #[cfg(unix)]
    let mut command = {
        let mut c = Command::new("/bin/sh");
        c.arg("-c").arg(cmd);
        c
    };
    #[cfg(not(unix))]
    let mut command = {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(cmd);
        c
    };
    command.current_dir(cwd).env_clear().envs(env).stdin(Stdio::null()).kill_on_drop(true);
    #[cfg(unix)]
    {
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        command.creation_flags(CREATE_NEW_PROCESS_GROUP);
    }
    #[cfg(unix)]
    {
        let (reader, writer) = std::io::pipe()?;
        let second = writer.try_clone()?;
        command.stdout(Stdio::from(writer)).stderr(Stdio::from(second));
        let child = command.spawn()?;
        // the write ends live in `command`: drop them, or the pipe never reaches its end
        drop(command);
        let rx = tokio::net::unix::pipe::Receiver::from_owned_fd(reader.into())?;
        Ok((child, Output { rx }))
    }
    #[cfg(not(unix))]
    {
        use tokio::io::AsyncReadExt;
        command.stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = command.spawn()?;
        let (tx, rx) = tokio::sync::mpsc::channel::<Vec<u8>>(64);
        if let Some(mut out) = child.stdout.take() {
            let tx = tx.clone();
            tokio::spawn(async move {
                let mut buf = vec![0u8; 8192];
                while let Ok(n) = out.read(&mut buf).await {
                    if n == 0 || tx.send(buf[..n].to_vec()).await.is_err() {
                        break;
                    }
                }
            });
        }
        if let Some(mut err) = child.stderr.take() {
            tokio::spawn(async move {
                let mut buf = vec![0u8; 8192];
                while let Ok(n) = err.read(&mut buf).await {
                    if n == 0 || tx.send(buf[..n].to_vec()).await.is_err() {
                        break;
                    }
                }
            });
        }
        Ok((child, Output { rx }))
    }
}
