import { Text } from 'react-email';

import { EmailLayout, textStyle } from './layout';

export const otpEmailSubject = 'Votre code de connexion HoopersClub';

type OtpEmailProps = {
  code: string;
  expiresInMinutes: number;
};

/** One-time password to sign in. */
export function OtpEmail({ code, expiresInMinutes }: OtpEmailProps) {
  return (
    <EmailLayout preview={`Votre code de connexion : ${code}`}>
      <Text style={textStyle}>Bonjour,</Text>
      <Text style={textStyle}>Voici votre code de connexion à usage unique :</Text>
      <Text
        style={{
          ...textStyle,
          fontSize: '32px',
          fontWeight: 700,
          letterSpacing: '8px',
          margin: '8px 0 24px',
        }}
      >
        {code}
      </Text>
      <Text style={textStyle}>
        Ce code est valable {expiresInMinutes} minutes. Ne le communiquez à personne.
      </Text>
    </EmailLayout>
  );
}
