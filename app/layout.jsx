import './styles.css';

export const metadata = {
  title: 'Verbale',
  description: 'Trascrizioni audio e cronologia privata.',
};

export default function RootLayout({ children }) {
  return <html lang="it"><body>{children}</body></html>;
}
