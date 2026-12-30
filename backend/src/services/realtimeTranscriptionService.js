import { WebSocket, WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { getSarvamClient } from '../config/sarvam.js';

const REALTIME_PATH = '/ws/sarvam';
const SUPPORTED_LANGUAGES = new Set(['auto', 'en-IN', 'hi-IN', 'kn-IN']);
const MAX_AUDIO_FRAME_BYTES = 16000;

const allowedOrigins = new Set([
  env.FRONTEND_ORIGIN,
  env.FRONTEND_ORIGIN.replace('localhost', '127.0.0.1'),
  env.FRONTEND_ORIGIN.replace('127.0.0.1', 'localhost'),
]);

export function attachRealtimeTranscription(server) {
  const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', (request, socket, head) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host}`);
    if (requestUrl.pathname !== REALTIME_PATH) {
      socket.destroy();
      return;
    }

    const origin = request.headers.origin;
    if (origin && !allowedOrigins.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit('connection', client, request, requestUrl);
    });
  });

  webSocketServer.on('connection', (client, _request, requestUrl) => {
    const languageCode = requestUrl.searchParams.get('language_code') || 'auto';
    if (!SUPPORTED_LANGUAGES.has(languageCode)) {
      client.close(1008, 'Unsupported language selection.');
      return;
    }

    let upstream;
    let closing = false;
    let endRequested = false;
    let endTimeout = null;
    let readySent = false;

    const send = (payload) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(payload));
      }
    };

    const closeUpstream = () => {
      if (endTimeout) {
        clearTimeout(endTimeout);
        endTimeout = null;
      }
      if (upstream) {
        upstream.close();
        upstream = null;
      }
    };

    const fail = (message) => {
      if (closing) return;
      closing = true;
      send({ event: 'error', message });
      closeUpstream();
      if (client.readyState === WebSocket.OPEN) client.close(1011, 'Realtime transcription unavailable.');
    };

    client.on('message', (data, isBinary) => {
      if (!upstream || upstream.readyState !== WebSocket.OPEN || closing || endRequested) return;

      if (isBinary) {
        const audio = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (audio.length === 0 || audio.length > MAX_AUDIO_FRAME_BYTES) {
          fail('Audio frame was outside the supported size.');
          return;
        }

        try {
          upstream.sendRealtimeAudioInput({
            event: 'audio_input',
            audio: audio.toString('base64'),
          });
        } catch {
          fail('Could not send microphone audio to Sarvam.');
        }
        return;
      }

      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        fail('Received an invalid realtime control message.');
        return;
      }

      if (message.event === 'end') {
        endRequested = true;
        try {
          upstream.sendRealtimeEnd({ event: 'end' });
          endTimeout = setTimeout(() => {
            closing = true;
            closeUpstream();
            if (client.readyState === WebSocket.OPEN) client.close(1000, 'Stream ended.');
          }, 3000);
        } catch {
          closing = true;
          closeUpstream();
          if (client.readyState === WebSocket.OPEN) client.close(1000, 'Stream ended.');
        }
      } else if (message.event === 'ping') {
        try {
          upstream.sendRealtimePing({ event: 'ping' });
        } catch {
          fail('Could not keep the Sarvam stream open.');
        }
      }
    });

    client.on('close', () => {
      closing = true;
      closeUpstream();
    });

    client.on('error', () => {
      closing = true;
      closeUpstream();
    });

    try {
      const sarvam = getSarvamClient();
      void (async () => {
        upstream = await sarvam.speechToTextRealtimeStreaming.connect({
          language_code: languageCode,
          model: 'saaras:v4',
          stream_type: 'balanced',
          mode: 'codemix',
          endpointing: 'vad',
          encoding: 'linear16',
          sample_rate: '16000',
          silence_duration_ms: '700',
          min_speech_duration_ms: '100',
          'Api-Subscription-Key': env.SARVAM_API_KEY,
          reconnectAttempts: 0,
          connectionTimeoutInSeconds: 10,
          shouldReconnect: () => false,
        });
        if (closing || client.readyState !== WebSocket.OPEN) {
          upstream.close();
          upstream = null;
          return;
        }

        upstream.on('open', () => {
          if (closing || readySent) return;
          readySent = true;
          send({ event: 'ready', model: 'saaras:v4' });
        });
        upstream.on('message', (message) => {
          send(message);
          if (message.event === 'session.end') {
            closing = true;
            closeUpstream();
            if (client.readyState === WebSocket.OPEN) client.close(1000, 'Stream ended.');
          } else if (message.event === 'error' && message.is_fatal) {
            fail(message.message || 'Sarvam realtime transcription failed.');
          }
        });
        upstream.on('close', (event) => {
          if (!closing) {
            fail(`Sarvam realtime connection closed (${event.code || 'unknown'}).`);
          }
        });
        upstream.on('error', (error) => {
          fail(error.message || 'Sarvam realtime connection failed.');
        });

        upstream.connect();
        await upstream.waitForOpen();
        if (!readySent && !closing) {
          readySent = true;
          send({ event: 'ready', model: 'saaras:v4' });
        }
      })().catch((error) => {
        fail(error.message || 'Could not connect to Sarvam realtime transcription.');
      });
    } catch (error) {
      fail(error.message || 'Sarvam realtime transcription is not configured.');
    }
  });

  server.on('close', () => webSocketServer.close());
  return webSocketServer;
}
