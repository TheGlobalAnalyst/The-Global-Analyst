import Link from 'next/link';

export default function Header(){
  return (
    <header className="siteHeader">
      <div className="container topbar">
        <Link href="/" className="brand">
          <img src="/logo.png" alt="The Global Analyst" className="logo"/>
          <div>
            <div className="brandName">The Global Analyst</div>
            <div className="tagline">AI powered News and Analysis</div>
          </div>
        </Link>
      </div>
      <div className="container nav">
        <Link href="/news">News</Link>
        <Link href="/analysis"><span className="navLong">Analysis &amp; More</span><span className="navShort">Analysis</span></Link>
        <Link href="/regions">Regions</Link>
        <Link href="/newsletters" className="navNewsletters">Newsletters</Link>
        <Link href="/about">About</Link>
        <span className="navSpacer"/>
        <Link href="/newsletters" className="subscribe">Subscribe</Link>
      </div>
    </header>
  );
}
