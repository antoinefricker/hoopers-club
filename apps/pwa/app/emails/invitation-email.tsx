import { Button, Text } from 'react-email';

import { EmailLayout, textStyle } from './layout';

export const invitationEmailSubject = 'Invitation à rejoindre HoopersClub';

type InvitationEmailProps = {
  /** The name of the person who sent the invitation. */
  inviterName: string;
  /** The roles the invitation gives, as a person reads them. Empty for a plain account. */
  roleLabels: string[];
  url: string;
  expiresInDays: number;
};

/** Link to create an account. */
export function InvitationEmail({
  inviterName,
  roleLabels,
  url,
  expiresInDays,
}: InvitationEmailProps) {
  return (
    <EmailLayout preview={`${inviterName} vous invite à rejoindre HoopersClub`}>
      <Text style={textStyle}>Bonjour,</Text>
      <Text style={textStyle}>
        {inviterName} vous invite à créer un compte sur HoopersClub, le site de votre club.
      </Text>
      {roleLabels.length > 0 && (
        <Text style={textStyle}>
          {roleLabels.length > 1 ? 'Rôles prévus' : 'Rôle prévu'} : {roleLabels.join(', ')}.
        </Text>
      )}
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
        Créer mon compte
      </Button>
      <Text style={{ ...textStyle, margin: '24px 0 8px' }}>
        Ce lien est valable {expiresInDays} jours et ne peut servir qu’une fois. Si le bouton ne
        fonctionne pas, copiez cette adresse dans votre navigateur :
      </Text>
      <Text style={{ ...textStyle, fontSize: '14px', wordBreak: 'break-all' }}>{url}</Text>
    </EmailLayout>
  );
}
