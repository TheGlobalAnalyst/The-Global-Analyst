import styles from '../about/page.module.css';

export const metadata = { title: 'Privacy', description: 'How The Global Analyst handles personal data.' };

const CONTACT = 'thesahelbrief@gmail.com';
const UPDATED = '10 December 2026';

function Block({ title, children }) {
  return (
    <section className={styles.mission}>
      <div><h2>{title}</h2></div>
      <div className={styles.missionCopy}>{children}</div>
    </section>
  );
}

export default function Privacy(){
  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Privacy</p>
        <h1>How we handle your data</h1>
        <p className={styles.deck}>We collect as little as we can. This website sets no cookies and uses no analytics or advertising trackers. Last updated {UPDATED}.</p>
      </section>

      <Block title="Who is responsible">
        <p>The Global Analyst, publisher of The Sahel Brief. You can reach us about anything concerning your data at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      </Block>

      <Block title="Visiting the website">
        <p>When you open a page, our hosting provider Vercel automatically processes technical data needed to deliver it, such as your IP address, browser type and the time of the request, and keeps it in short-lived server logs for security and troubleshooting. The legal basis is our legitimate interest in running a secure website (Art. 6(1)(f) GDPR).</p>
      </Block>

      <Block title="The newsletter">
        <p>If you subscribe to The Sahel Brief, we process your email address to send you the newsletter. You confirm your subscription through a link in a confirmation email, and you can unsubscribe at any time with the link in every issue. The legal basis is your consent (Art. 6(1)(a) GDPR); withdrawing it does not affect earlier processing.</p>
        <p>The newsletter is sent through Buttondown, which stores your address and may record technical data such as whether an email was delivered or opened. We keep your address until you unsubscribe.</p>
      </Block>

      <Block title="Writing to us">
        <p>If you email us, we use your address and message only to answer you, and delete them when they are no longer needed. Our mailbox is hosted by Google (Gmail).</p>
      </Block>

      <Block title="Service providers and transfers">
        <p>Vercel (website hosting), Buttondown (newsletter) and Google (email) process data on our behalf. Some of them are based in the United States or may process data there; such transfers rely on the EU–US Data Privacy Framework or standard contractual clauses. Our articles are stored with Supabase; that database holds no personal data about readers.</p>
      </Block>

      <Block title="Your rights">
        <p>You have the right to access, correct or delete your data, to restrict or object to its processing, to data portability, and to withdraw consent at any time. Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. You can also complain to a data protection supervisory authority.</p>
      </Block>
    </main>
  );
}
