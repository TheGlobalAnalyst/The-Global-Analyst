import SubscribeForm from '../../components/SubscribeForm';

export const metadata = {title:'Newsletters'};

export default function Newsletters(){
  return (
    <main className="container">
      <section className="pageHero">
        <div className="kicker">Email briefings</div>
        <h1>Newsletters</h1>
        <p>Every morning, what changed, why it matters and where the evidence leads, with every source linked.</p>
      </section>
      <section className="newsletterCards">
        <article className="newsletterCard">
          <div className="kicker">Daily · Sahel</div>
          <h2>The Sahel Brief</h2>
          <p>A daily briefing on Mali, Burkina Faso, Niger, Mauritania, Chad and Sudan, in your inbox before 7:30 Central European Time: the day’s top stories, the shorter items worth knowing, and our analysis, features and background.</p>
          <SubscribeForm/>
        </article>
        <article className="newsletterCard" style={{opacity:.48}}>
          <div className="kicker">Coming later</div>
          <h2>More regional briefs</h2>
          <p>More regional and thematic briefings will follow as our coverage grows.</p>
        </article>
      </section>
    </main>
  );
}
