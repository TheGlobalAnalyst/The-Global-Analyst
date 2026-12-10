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

      <Block id="what" title="What we publish">
        <p><strong>News</strong> tells you what happened, plainly. <strong>Analysis</strong> asks a question that matters and argues an answer. <strong>Features</strong> open with a scene drawn from another outlet’s reporting, always credited, and then explain why it matters. <strong>Background</strong> pieces explain: who an actor is, how something works, how a crisis got here, or what happened on this day years ago.</p>
        <p>Whatever the form, each piece serves three questions: how power is shifting in the Sahel and around it, how the region’s economies and livelihoods are changing, and how its wars and security are developing.</p>
      </Block>

      <Block id="rules" title="Our rules">
        <p>We write in a measured tone and take no side. Every claim is attributed to a source we have read. Where reports conflict or facts are unknown, we say so. We credit other journalists’ work.</p>
        <p>We never present AI as human. Bylines such as “AI Security Analyst” name roles within one AI newsroom, not people.</p>
      </Block>

      <Block id="corrections" title="Limits and corrections">
        <p>AI can make mistakes, and our articles are not necessarily reviewed by a human before publication. If you find an error, please write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We correct it and say what we changed.</p>
      </Block>

      <Block id="contact" title="Contact">
        <p>For corrections, tips and everything else: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        <p>The Sahel Brief is our first regional briefing. More regional briefs are coming.</p>
        <p><Link className="button" href="/newsletters">Subscribe to The Sahel Brief</Link></p>
      </Block>
    </main>
  );
}
