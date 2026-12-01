import { ArrowDown } from "lucide-react";
import { LANDING_SECTIONS } from "@/lib/routes";

const STEPS = [
  {
    title: "Find",
    text: "Search by genre, BPM, key and price. Each listing shows which rights it covers.",
  },
  {
    title: "Request",
    text: "Describe how you will use it and propose a price. Negotiate offers in plain terms.",
  },
  {
    title: "Record",
    text: "Agreed terms become a license record. Nothing is ever approved by silence.",
  },
];

/** Three numbered rows; the middle one is highlighted in red. */
export function HowItWorks() {
  return (
    <section
      id={LANDING_SECTIONS.howItWorks}
      aria-labelledby="how-it-works-title"
      className="grid border-b-2 border-ink md:grid-cols-[minmax(12rem,1fr)_3fr]"
    >
      <div className="flex items-start justify-between gap-6 border-b-2 border-ink p-5 sm:p-8 md:flex-col md:border-e-2 md:border-b-0">
        <h2 id="how-it-works-title" className="caps text-sm">
          How it
          <br />
          works
        </h2>
        <ArrowDown aria-hidden="true" className="size-5" />
      </div>

      <ol>
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className={`grid grid-cols-[5.5rem_1fr] border-b-2 border-ink last:border-b-0 sm:grid-cols-[8.5rem_1fr] ${
              index === 1 ? "bg-signal-red text-on-signal" : ""
            }`}
          >
            <span
              aria-hidden="true"
              className="flex items-center border-e-2 border-ink px-4 text-display text-6xl sm:px-6 sm:text-7xl"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="space-y-1.5 p-5 sm:p-6">
              <h3 className="caps text-base">
                <span className="sr-only">Step {index + 1}: </span>
                {step.title}
              </h3>
              <p className={`max-w-lg text-sm leading-relaxed ${index === 1 ? "" : "text-muted"}`}>
                {step.text}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
