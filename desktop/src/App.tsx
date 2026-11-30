import LyricsOverlay from './components/LyricsOverlay';
import SettingsWindow from './components/SettingsWindow';

function App() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');

  if (view === 'settings') {
    return <SettingsWindow />;
  }

  return <LyricsOverlay />;
}

export default App;
