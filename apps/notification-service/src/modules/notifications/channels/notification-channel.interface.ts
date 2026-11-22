export interface NotificationChannelPort {
  send(params: {
    userId: string;
    title: string;
    body: string;
    payload?: Record<string, unknown>;
  }): Promise<void>;
}
