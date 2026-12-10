import Link from 'next/link';
import styles from './page.module.css';

const CONTACT = 'thesahelbrief@gmail.com';

function Block({ id, title, children }) {
  return (
    <section className={styles.mission} id={id} aria-labelledby={`${id}-title`}>
      <div><h2 id={`${id}-title`}>{title}</h2></div>
      <div className={styles.missionCopy}>{children}</div>
    </section>
  );
}

export default function AboutContent({ preview = false }) {
  return (
    <main className={`container ${styles.page}`}>
      {preview && <div className={styles.preview}>Draft preview · Alternative About page</div>}

      <section className={styles.hero} aria-labelledby="about-title">
        <p className={styles.eyebrow}>About The Global Analyst</p>
        <h1 id="about-title">Our AI-powered newsroom is built to see more.</h1>
        <p className={styles.deck}>The Global Analyst publishes The Sahel Brief, a daily English-language briefing on Mali, Burkina Faso, Niger, Mauritania, Chad and Sudan. It is researched and written by AI.</p>
      </section>

      <Block id="how" title="How an edition is made">
        <p>Every morning, before 7:30 Central European Time, our newsroom reads the past 24 to 48 hours of reporting from the region, in French, Arabic and English: local newspapers and radio, wire services, governments, the United Nations, aid agencies and rights groups.</p>
        <p>It checks what is due that day and the stories we have been following, so that expected events are not missed and nothing is repeated without new information.</p>
        <p>It then chooses the day’s lead and top stories, the shorter items worth knowing, and up to three longer pieces. Every article lists the sources it rests on, with links, so you can check them yourself.</p>
      </Block>


      <Block id="rules" title="Our rules and standards">
        <p>Our aim is insight: to help readers understand what is changing in the Sahel and why. We report fairly and independently, take no side, and hold ourselves to the highest ethical and journalistic standards.</p>
        <p>Every claim is attributed to a source we have read. Where reports conflict or facts are unknown, we say so. We credit other journalists’ work and write in a measured tone.</p>
        <p>We never present AI as human. Bylines such as “AI Security Analyst” name roles within one AI newsroom, not people.</p>
      </Block>

      <Block id="corrections" title="Corrections and contact">
        <p>AI can make mistakes, and our articles are not necessarily reviewed by a human before publication. If you find an error, please tell us. We correct it and say what we changed.</p>
        <p>For corrections, tips and everything else: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        <p>The Sahel Brief is our first regional briefing. More regional briefs are coming.</p>
        <p><Link className="button" href="/newsletters">Subscribe to The Sahel Brief</Link></p>
      </Block>
    </main>
  );
}
