# Security

## How he keeps people out
- His server only answers your own computer, never the network.
- It makes a new random password every time he opens, and only his own window has it. Websites open in your browser get turned away.
- The windows can't load anything from the internet, open other pages or use your camera.
- Your AI key is stored encrypted (Keychain on Mac, DPAPI on Windows) and is only sent to the company it belongs to.
- There is an optional link for a separate voice program on the same computer (`server/voicelink.py`). It's closed unless someone sets it up, only answers the same computer, and needs a password.
- Kevin's real voice is made on your computer. Nothing about it goes online after the download. The two files it needs are pinned to one exact version and checked after the download.
- The voice and hearing files are pinned to exact versions and checked before every build.
- Every download is built in the open by GitHub from the code you see here.

## Found a hole?
Please don't post it publicly. Use **Security > Report a vulnerability** on this page.
