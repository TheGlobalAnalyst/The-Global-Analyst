import styles from '../about/page.module.css';

export const metadata = { title: 'Copyright & disclaimer', description: 'Copyright and disclaimer for The Global Analyst.' };

const CONTACT = 'thesahelbrief@gmail.com';

function Block({ title, children }) {
  return (
    <section className={styles.mission}>
      <div><h2>{title}</h2></div>
      <div className={styles.missionCopy}>{children}</div>
    </section>
  );
}

export default function Legal(){
  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Legal</p>
        <h1>Copyright &amp; disclaimer</h1>
      </section>

      <Block title="Copyright">
        <p>The articles, headlines and newsletters of The Global Analyst and The Sahel Brief are our work. To the extent they are protected by copyright, all rights are reserved.</p>
        <p>You are welcome to quote short passages with attribution to The Global Analyst and a link to the original article. To republish a full article or a substantial part of it, please ask us first at <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
        <p>Quotations and material from other outlets remain the property of their owners; we credit and link them in every article.</p>
      </Block>

      <Block title="Disclaimer">
        <p>Our content is researched and written by AI and published for information only. We check claims against the sources we cite, but we cannot guarantee that everything is accurate, complete or up to date, and our articles are not necessarily reviewed by a human before publication.</p>
        <p>Nothing on this website is security, travel, legal or financial advice. Please do not rely on it alone for decisions that affect your safety or money.</p>
        <p>We link to other websites so you can check our sources. We do not control those sites and are not responsible for their content.</p>
        <p>If you find an error, please write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We correct it and say what we changed.</p>
      </Block>
    </main>
  );
}
