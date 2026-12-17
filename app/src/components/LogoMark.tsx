/** Monogramme « A » imprimé en deux passes décalées (turquoise sous jaune) dans un tampon riso. */
export function LogoMark({ size = 56 }: { size?: number }) {
  return (
    <svg
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="512" height="512" fill="#171a3a" />
      <rect x="58" y="58" width="412" height="412" fill="none" stroke="#24d6c3" strokeWidth="20" />
      <rect x="42" y="42" width="412" height="412" fill="none" stroke="#f4f0e6" strokeWidth="20" />
      <path
        fill="#24d6c3"
        fillRule="evenodd"
        transform="translate(20 18)"
        d="M192 92 H288 L384 386 H300 L282 318 H198 L180 386 H96 Z M240 152 L208 264 H272 Z"
      />
      <path
        fill="#ffe800"
        fillRule="evenodd"
        d="M192 92 H288 L384 386 H300 L282 318 H198 L180 386 H96 Z M240 152 L208 264 H272 Z"
      />
    </svg>
  );
}
