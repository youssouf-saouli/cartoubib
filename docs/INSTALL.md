# Installation guide (beginner friendly)

🇫🇷 [Version française](INSTALL.fr.md)

## 1. Install Python (once)

1. Download Python 3.10 or newer from https://www.python.org/downloads/.
2. **Windows:** on the first screen, tick **"Add python.exe to PATH"**.

## 2. Get the project

On GitHub, click **Code**, then **Download ZIP**, and unzip it.

## 3. Start it

| System | What to do |
|---|---|
| Windows | Double-click `scripts/run.bat` |
| macOS / Linux | Open a terminal in the folder and run `./scripts/run.sh` |

Your browser opens http://localhost:8090. To stop, press `Ctrl + C` in the terminal window.

## Troubleshooting

| Problem | Fix |
|---|---|
| `python` is not recognised | Reinstall Python and tick "Add python.exe to PATH" |
| `./scripts/run.sh: Permission denied` | Run `chmod +x scripts/run.sh` once |
| Port 8090 already in use | `python scripts/serve.py 8091` |
| Empty page after double-clicking `index.html` | Browsers block this: use `scripts/run.bat` or `scripts/run.sh` |
