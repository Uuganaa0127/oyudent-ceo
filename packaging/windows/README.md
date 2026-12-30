# Oyudent Link 3.0.0 for Windows x64

Use `Oyudent-Link-3.0.0-Setup-x64.exe` on each Windows PC. The current build is unsigned. Check the source and checksum before opening it. Follow your organization’s policies for installing software.

1. Start the Mac workspace and its private Live Link. Sign in to Tailscale on this PC using the account authorized on the Mac.
2. Open the installer. It copies the launcher into `%LocalAppData%\Programs\Oyudent Link` for the signed-in Windows user and creates **Oyudent Link** on the desktop. It requires neither Python nor administrator access.
3. Check the address against **Computers** on the Mac. If Tailscale lists a single online Mac on your own account, the launcher suggests it. Otherwise, paste the private HTTPS address from the Mac. You can edit the address here any time the AI receiver is stopped.
4. Select **Open workspace**. Enter the Mac’s six-digit workspace code in the browser when prompted. The browser uses the Mac’s live records while connected. Keep the Mac awake and the private link running. The launcher saves the validated address in `Link.ini`.

Use **Find Mac** after signing in to Tailscale or reconnecting your network. An address you typed or saved stays in place if a different Mac is found. Clear the address and select **Find Mac** again to see the new suggestion. If several Macs are online, use **Copy address** on the correct Mac. Check the private name before connecting.

## Optional AI receiver

Select **AI receiver** and confirm the Mac address. Generate a separate AI code for Home or Work on the Mac. Enter this code and press **Start**. Keep the window open for as long as this PC should handle tasks. Closing the browser leaves the receiver running until you press **Stop** or close the launcher. The launcher creates no startup or background service.

If a connection fails during an established AI session, the launcher waits 15 seconds, then 30 seconds, then one minute between attempts. A pending answer stays in memory for retries. Choose **Stop** to cancel. If the Mac has revoked the pairing, ask for a new AI code.

Leave the model blank for count summaries. To handle questions, type the exact name and tag of a model already installed in Ollama on this PC. The receiver checks the local model list and metadata at loopback before sending a prompt. It accepts structured aggregate reviews and optional questions, and returns text only.

Select **Save pairing and reconnect on launch** to keep the AI token and model in the current user’s Windows Credential Manager on this PC. Each saved pairing uses the exact Mac hostname. Opening the launcher again reconnects to the last saved host. After **Stop**, you can press **Start** with a blank code and that option checked to reuse a saved pairing. To remove it, stop the receiver, make sure that Mac’s address is shown and choose **Forget**. To revoke the pairing, choose **Unpair** on the Mac. If you stopped a session without saving it, unpair on the Mac before getting a new code.

## Update or remove

Close the launcher before running a newer installer. To remove the application, use **Forget** for each saved Mac, revoke access on the Mac, sign out of the browser workspace, close the launcher, and delete its desktop shortcut and the folder `%LocalAppData%\Programs\Oyudent Link`. The Mac retains the business records.

## Build and verification

From this directory in the original project, use `python3 build.py` followed by `python3 test.py`. Build tools are Python 3.9+, Clang, and either lld-link or Rust’s rust-lld. The build reads the project’s English and Mongolian packet labels directly from the source. It imports only standard Windows DLLs at runtime.

The tests compare a clean rebuild byte for byte, inspect PE architecture, ASLR, NX, imports, resources and manifest, and compile a portable C test using simulated WinHTTP and Credential Manager calls. They validate the resulting packets with the Mac server’s validator.

Before a Windows rollout, verify on a Windows x64 PC that the installer creates a working shortcut, the suggested Mac matches the private address, the browser pairs and receives a test change, and a saved AI receiver reconnects and can be forgotten. These Windows UI and network checks cannot be performed by the portable tests.
