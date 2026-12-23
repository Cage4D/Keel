export const metadata = { title: "Page not found | Keel" };

export default function NotFound() {
  return (
    <main>
      <section className="hero">
        <div>
          <h1>This page doesn&apos;t exist.</h1>
          <div className="cta"><a className="btn pri" href="/#replay">Back to the replay</a></div>
        </div>
      </section>
    </main>
  );
}
