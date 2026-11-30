import type { ReactNode } from 'react';
import { Body, Container, Head, Heading, Hr, Html, Preview, Text } from 'react-email';

const styles = {
  body: {
    backgroundColor: '#f4f4f5',
    fontFamily: 'Helvetica, Arial, sans-serif',
    margin: 0,
    padding: '24px 0',
  },
  container: {
    backgroundColor: '#ffffff',
    borderRadius: '8px',
    margin: '0 auto',
    maxWidth: '480px',
    padding: '32px',
  },
  brand: { color: '#18181b', fontSize: '20px', fontWeight: 700, margin: '0 0 24px' },
  hr: { borderColor: '#e4e4e7', margin: '24px 0 16px' },
  footer: { color: '#71717a', fontSize: '12px', lineHeight: '18px', margin: 0 },
} as const;

type EmailLayoutProps = {
  /** Short text shown next to the subject in mailboxes. */
  preview: string;
  children: ReactNode;
};

/** Shared frame of every email: French, one column, with the club name on top. */
export function EmailLayout({ preview, children }: EmailLayoutProps) {
  return (
    <Html lang="fr">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Heading as="h1" style={styles.brand}>
            HoopersClub
          </Heading>
          {children}
          <Hr style={styles.hr} />
          <Text style={styles.footer}>
            Vous recevez cet email car une demande a été faite avec votre adresse sur HoopersClub.
            Si vous n’êtes pas à l’origine de cette demande, vous pouvez l’ignorer.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export const textStyle = {
  color: '#27272a',
  fontSize: '16px',
  lineHeight: '24px',
  margin: '0 0 16px',
} as const;
