import { openText } from './forumChatCrypto.service';

export const previewSelect = {
  body: true,
  poll: { select: { question: true } },
  attachments: { select: { original_name: true } },
} as const;

interface PreviewMessage {
  body: string;
  poll: { question: string } | null;
  attachments: { original_name: string }[];
}

export function chatPreview(roomId: string, message: PreviewMessage) {
  const text = openText(roomId, message.body);
  if (text) return text;
  if (message.poll) return '📊 ' + openText(roomId, message.poll.question);
  if (!message.attachments.length) return '';
  const voiceOnly = message.attachments.every(file =>
    /^voice-.*\.(webm|ogg|m4a)$/i.test(openText(roomId, file.original_name)));
  return voiceOnly ? '🎙 Voice message' : 'Attachment';
}
