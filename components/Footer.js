import Link from 'next/link';

export default function Footer(){
  return (
    <footer className="footer">
      <div className="container footerInner">
        <div>
          <div className="footerBrand">The Global Analyst</div>
          <div className="footerTag">See more. Miss less. Understand what matters.</div>
        </div>
        <div className="footerLinks">
          <Link href="/about">About</Link>
          <Link href="/newsletters">Newsletters</Link>
          <Link href="/about#corrections">Corrections</Link>
          <a href="mailto:thesahelbrief@gmail.com">Contact</a>
          <Link href="/privacy">Privacy</Link>
          <Link href="/legal">Copyright &amp; disclaimer</Link>
        </div>
      </div>
    </footer>
  );
}
