const http = require('http');
const { WebSocketServer } = require('ws');
const { WebcastPushConnection } = require('tiktok-live-connector');

const PORT = Number(process.env.PORT) || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: true, service: 'doan-chu-tiktok-bridge' }));
});

const wss = new WebSocketServer({ server });

function sendJson(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (ws) => {
  let tiktokConn = null;

  const cleanupTikTok = () => {
    if (tiktokConn) {
      try {
        tiktokConn.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      tiktokConn = null;
    }
  };

  sendJson(ws, { type: 'status', status: 'disconnected' });

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === 'disconnect') {
      cleanupTikTok();
      sendJson(ws, { type: 'status', status: 'disconnected' });
      return;
    }

    if (msg.type === 'connect') {
      const cleanUsername = String(msg.username || '')
        .trim()
        .replace(/^@+/, '');

      if (!cleanUsername) {
        sendJson(ws, {
          type: 'status',
          status: 'error',
          message: 'Thiếu username TikTok.',
        });
        return;
      }

      cleanupTikTok();
      sendJson(ws, {
        type: 'status',
        status: 'connecting',
        message: `Đang kết nối @${cleanUsername}...`,
      });

      const conn = new WebcastPushConnection(cleanUsername, {
        enableExtendedGiftInfo: false,
      });
      tiktokConn = conn;

      conn.on('chat', (data) => {
        sendJson(ws, {
          type: 'comment',
          id: data.msgId || `${data.uniqueId}-${Date.now()}-${Math.random()}`,
          uniqueId: data.uniqueId || 'viewer',
          nickname: data.nickname || data.uniqueId || 'Khán giả',
          avatar: data.profilePictureUrl || '',
          comment: String(data.comment || '').trim(),
          timestamp: Date.now(),
        });
      });

      conn.on('streamEnd', () => {
        sendJson(ws, {
          type: 'status',
          status: 'disconnected',
          message: `Phiên live @${cleanUsername} đã kết thúc.`,
        });
      });

      conn.on('disconnected', () => {
        if (tiktokConn === conn) {
          sendJson(ws, {
            type: 'status',
            status: 'disconnected',
            message: 'Đã ngắt kết nối với phòng live.',
          });
        }
      });

      try {
        await conn.connect();
        if (tiktokConn === conn) {
          sendJson(ws, {
            type: 'status',
            status: 'connected',
            message: `Đang nghe bình luận @${cleanUsername}`,
          });
        }
      } catch (err) {
        cleanupTikTok();
        sendJson(ws, {
          type: 'status',
          status: 'error',
          message: `Không nối được @${cleanUsername} (hãy chắc chắn kênh đang LIVE).`,
        });
      }
    }
  });

  ws.on('close', () => {
    cleanupTikTok();
  });
});

server.listen(PORT, () => {
  console.log(`TikTok bridge listening on port ${PORT}`);
});
