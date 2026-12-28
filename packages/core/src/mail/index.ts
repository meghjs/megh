export * from "./types";
export { MailError } from "./errors";
export {
  mailConfigFromEnv,
  resolveMailConfig,
  type MailConfig,
  type MailerConfig,
  type ResolvedMailConfig,
  type SmtpMailerConfig,
  type LogMailerConfig,
  type ArrayMailerConfig,
  type MailQueueConfig,
  type SendGridMailerConfig,
  type MailgunMailerConfig,
  type PostmarkMailerConfig,
  type ResendMailerConfig,
  type FailoverMailerConfig,
  type AttachmentAccess,
  mailerProblem,
} from "./config";
export {
  MailQueue,
  DEFAULT_MAIL_JOB_OPTIONS,
  type QueuedMailPayload,
} from "./queue";
export { Mailable } from "./mailable";
export { Mailer, mailer, PendingMail, MailFake, SentMail } from "./mailer";
export {
  SmtpMailTransport,
  LogMailTransport,
  ArrayMailTransport,
  FailoverMailTransport,
} from "./transports";
export {
  SendGridMailTransport,
  MailgunMailTransport,
  PostmarkMailTransport,
  ResendMailTransport,
  MailTransportError,
} from "./http-transports";
export {
  /** @deprecated Use {@link SmtpMailTransport}, the same class. Removed in 1.0. */
  SmtpMailTransport as SmtpTransport,
  /** @deprecated Use {@link LogMailTransport}, the same class. Removed in 1.0. */
  LogMailTransport as LogTransport,
  /** @deprecated Use {@link ArrayMailTransport}, the same class. Removed in 1.0. */
  ArrayMailTransport as ArrayTransport,
  /** @deprecated Use {@link FailoverMailTransport}, the same class. Removed in 1.0. */
  FailoverMailTransport as FailoverTransport,
} from "./transports";
export {
  /** @deprecated Use {@link SendGridMailTransport}, the same class. Removed in 1.0. */
  SendGridMailTransport as SendGridTransport,
  /** @deprecated Use {@link MailgunMailTransport}, the same class. Removed in 1.0. */
  MailgunMailTransport as MailgunTransport,
  /** @deprecated Use {@link PostmarkMailTransport}, the same class. Removed in 1.0. */
  PostmarkMailTransport as PostmarkTransport,
  /** @deprecated Use {@link ResendMailTransport}, the same class. Removed in 1.0. */
  ResendMailTransport as ResendTransport,
} from "./http-transports";
