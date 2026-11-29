import { Button, Text } from 'react-email';

import { EmailLayout, textStyle } from './layout';

const buttonStyle = {
  backgroundColor: '#18181b',
  borderRadius: '6px',
  color: '#ffffff',
  display: 'inline-block',
  fontSize: '16px',
  padding: '12px 20px',
  textDecoration: 'none',
} as const;

export const approveEmailChangeSubject =
  'Approuvez le changement d’adresse de votre compte HoopersClub';
export const verifyNewEmailSubject = 'Confirmez votre nouvelle adresse HoopersClub';

type ApproveEmailChangeProps = {
  newEmail: string;
  url: string;
  expiresInMinutes: number;
};

/** Sent to the current address: the first of the two confirmations of an email change. */
export function ApproveEmailChangeEmail({
  newEmail,
  url,
  expiresInMinutes,
}: ApproveEmailChangeProps) {
  return (
    <EmailLayout preview="Approuvez le changement d’adresse de votre compte">
      <Text style={textStyle}>Bonjour,</Text>
      <Text style={textStyle}>
        Une demande a été faite pour remplacer l’adresse de votre compte par{' '}
        <strong>{newEmail}</strong>. Si c’est bien vous, approuvez le changement avec le bouton
        ci-dessous. Un second email sera alors envoyé à la nouvelle adresse.
      </Text>
      <Button href={url} style={buttonStyle}>
        Approuver le changement
      </Button>
      <Text style={{ ...textStyle, margin: '24px 0 8px' }}>
        Ce lien est valable {expiresInMinutes} minutes. Si vous n’êtes pas à l’origine de cette
        demande, ne faites rien : votre adresse ne changera pas.
      </Text>
      <Text style={{ ...textStyle, fontSize: '14px', wordBreak: 'break-all' }}>{url}</Text>
    </EmailLayout>
  );
}

type VerifyNewEmailProps = {
  url: string;
  expiresInMinutes: number;
};

/** Sent to the new address: the second confirmation. The address only changes once it is used. */
export function VerifyNewEmailEmail({ url, expiresInMinutes }: VerifyNewEmailProps) {
  return (
    <EmailLayout preview="Confirmez votre nouvelle adresse">
      <Text style={textStyle}>Bonjour,</Text>
      <Text style={textStyle}>
        Cette adresse va devenir celle de votre compte HoopersClub. Confirmez-la avec le bouton
        ci-dessous.
      </Text>
      <Button href={url} style={buttonStyle}>
        Confirmer mon adresse
      </Button>
      <Text style={{ ...textStyle, margin: '24px 0 8px' }}>
        Ce lien est valable {expiresInMinutes} minutes. Si le bouton ne fonctionne pas, copiez cette
        adresse dans votre navigateur :
      </Text>
      <Text style={{ ...textStyle, fontSize: '14px', wordBreak: 'break-all' }}>{url}</Text>
    </EmailLayout>
  );
}
