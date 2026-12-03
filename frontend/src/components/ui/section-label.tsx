import "./section-label.css";

export default function SectionLabel({ children }: { children: string }) {
  return <p className="section-label">{children}</p>;
}
