export function App() {
  return (
    <main className="welcome" aria-labelledby="welcome-title">
      <div className="welcome__mark" aria-hidden="true">AS</div>
      <p className="welcome__eyebrow">Your hospital visit, step by step</p>
      <h1 id="welcome-title">Awaaz Saathi</h1>
      <p className="welcome__instruction">Choose your language to begin</p>
      <div className="language-choices" aria-label="Choose your language">
        <button className="language-button" type="button" lang="te">
          <span className="language-button__native">తెలుగు</span>
          <span className="language-button__english">Telugu</span>
        </button>
        <button className="language-button" type="button" lang="hi">
          <span className="language-button__native">हिन्दी</span>
          <span className="language-button__english">Hindi</span>
        </button>
      </div>
    </main>
  );
}
