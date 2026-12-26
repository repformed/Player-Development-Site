import "./backToTop.css";

export default function BackToTop({ animate }: { animate: boolean }) {
  return (
    <div className="public-back-top">
      <button
        type="button"
        onClick={() => {
          const heading = document.querySelector<HTMLElement>("main.home h1");
          heading?.focus({ preventScroll: true });
          window.scrollTo({
            behavior: animate ? "smooth" : "auto",
            top: 0,
          });
        }}
      >
        <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path d="m4 9 6-6 6 6M10 3v14" stroke="#f2d78b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back to top
      </button>
    </div>
  );
}
