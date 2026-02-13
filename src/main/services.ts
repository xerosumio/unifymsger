export interface ServiceConfig {
  id: string
  name: string
  url: string
  icon: string
  iconUrl?: string // favicon data-URL or uploaded image data-URL
  partition: string
  userAgent?: string
  enabled: boolean
}

export const DEFAULT_SERVICES: ServiceConfig[] = [
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    url: 'https://web.whatsapp.com',
    icon: 'whatsapp',
    partition: 'persist:whatsapp',
    enabled: true
  },
  {
    id: 'google-chat',
    name: 'Google Chat',
    url: 'https://chat.google.com',
    icon: 'google-chat',
    partition: 'persist:google-chat',
    enabled: true
  },
  {
    id: 'slack',
    name: 'Slack',
    url: 'https://app.slack.com',
    icon: 'slack',
    partition: 'persist:slack',
    enabled: true
  },
  {
    id: 'telegram',
    name: 'Telegram',
    url: 'https://web.telegram.org/a',
    icon: 'telegram',
    partition: 'persist:telegram',
    enabled: true
  },
  {
    id: 'discord',
    name: 'Discord',
    url: 'https://discord.com/app',
    icon: 'discord',
    partition: 'persist:discord',
    enabled: true
  },
  {
    id: 'messenger',
    name: 'Messenger',
    url: 'https://www.messenger.com',
    icon: 'messenger',
    partition: 'persist:messenger',
    enabled: true
  },
  {
    id: 'wechat',
    name: 'WeChat',
    url: 'https://web.wechat.com',
    icon: 'wechat',
    partition: 'persist:wechat',
    enabled: false // Discontinued - kept as placeholder
  }
]
