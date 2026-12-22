export interface Mail { to: string; subject: string; text: string; /** Repetir o envio com a mesma chave não manda outro e-mail. */ key: string }
export type Mailer = (mail: Mail) => Promise<void>;

/** Envio pelo Resend. Nunca testado com uma conta real. */
export function resendMailer(apiKey: string, from: string, fetcher: typeof fetch = fetch): Mailer {
  return async ({ to, subject, text, key }) => {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`E-mail recusado: ${response.status}`);
  };
}
