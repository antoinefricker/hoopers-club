import { Button, Text } from 'react-email';

import { EmailLayout, textStyle } from './layout';

export const resetPasswordEmailSubject = 'Réinitialisation de votre mot de passe HoopersClub';

type ResetPasswordEmailProps = {
  url: string;
  expiresInMinutes: number;
};

/** Link to choose a new password. */
export function ResetPasswordEmail({ url, expiresInMinutes }: ResetPasswordEmailProps) {
  return (
    <EmailLayout preview="Choisissez un nouveau mot de passe">
      <Text style={textStyle}>Bonjour,</Text>
      <Text style={textStyle}>
        Vous avez demandé à réinitialiser votre mot de passe. Cliquez sur le bouton ci-dessous pour
        en choisir un nouveau.
      </Text>
      <Button
        href={url}
        style={{
          backgroundColor: '#18181b',
          borderRadius: '6px',
          color: '#ffffff',
          display: 'inline-block',
          fontSize: '16px',
          padding: '12px 20px',
          textDecoration: 'none',
        }}
      >
        Choisir un nouveau mot de passe
      </Button>
      <Text style={{ ...textStyle, margin: '24px 0 8px' }}>
        Ce lien est valable {expiresInMinutes} minutes. Si le bouton ne fonctionne pas, copiez cette
        adresse dans votre navigateur :
      </Text>
      <Text style={{ ...textStyle, fontSize: '14px', wordBreak: 'break-all' }}>{url}</Text>
    </EmailLayout>
  );
}
