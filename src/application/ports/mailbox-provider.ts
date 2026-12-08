export interface ProvisionMailboxInput {
  domain: string;
  idempotencyKey: string;
}

export interface ProvisionMailboxResult {
  externalId: string;
  status: 'ACTIVE' | 'FAILED';
}

export interface MailboxProvider {
  provisionMailbox(
    input: ProvisionMailboxInput,
  ): Promise<ProvisionMailboxResult>;
}
