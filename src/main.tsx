import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LanguageProvider} from './i18n.tsx';
import {TimezoneProvider} from './timezone.tsx';
import {NotificationsProvider} from './notifications.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <TimezoneProvider>
      <NotificationsProvider>
        <App />
      </NotificationsProvider>
    </TimezoneProvider>
  </LanguageProvider>
);
