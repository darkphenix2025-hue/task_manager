import { app, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import { startServer } from './server.mjs'

app.setName('task_manager')
let appUrl
let closeServer
let mainWindow
let closing = false

function openWindow() {
  if (closing) return
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'task_manager',
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  mainWindow = window
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = undefined
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, target) => {
    if (target !== appUrl) event.preventDefault()
  })
  window.once('ready-to-show', () => window.show())
  void window.loadURL(appUrl).catch((error) => {
    if (closing) return
    dialog.showErrorBox('无法打开任务管理窗口', error.message)
    app.quit()
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (closing) return
    const window = mainWindow
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    } else if (appUrl) {
      openWindow()
    }
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !closing) app.quit()
  })
  app.on('activate', () => {
    if (appUrl && !mainWindow) openWindow()
  })
  app.on('before-quit', (event) => {
    if (!closeServer || closing) return
    event.preventDefault()
    closing = true
    mainWindow?.close()
    void closeServer()
      .catch((error) => console.error('[server-close]', error))
      .finally(() => app.exit(0))
  })
  void app
    .whenReady()
    .then(async () => {
      const { url, close } = await startServer({
        port: 0,
        dataDirectory: join(app.getPath('userData'), 'data')
      })
      appUrl = url
      closeServer = close
      openWindow()
    })
    .catch((error) => {
      console.error('[desktop-start]', error)
      dialog.showErrorBox('无法启动任务管理客户端', error.message)
      app.quit()
    })
}
