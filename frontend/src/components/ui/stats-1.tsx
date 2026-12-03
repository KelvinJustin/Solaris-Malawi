import { MoveDownLeft, MoveUpRight } from "lucide-react";
import "./stats-1.css";

const stats = [
  {
    value: "500.000",
    change: "+20.1%",
    label: "Monthly active users",
    direction: "up",
    toneClass: "text-primary",
  },
  {
    value: "20.105",
    change: "-2%",
    label: "Daily active users",
    direction: "down",
    toneClass: "text-destructive",
  },
  {
    value: "$523.520",
    change: "+8%",
    label: "Monthly recurring revenue",
    direction: "up",
    toneClass: "text-success",
  },
  {
    value: "$1052",
    change: "+2%",
    label: "Cost per acquisition",
    direction: "up",
    toneClass: "text-primary",
  },
] as const;

export default function Stats1() {
  return (
    <section className="stats-1" aria-labelledby="stats-1-title">
      <div className="container mx-auto">
        <div className="stats-1__heading">
          <h2
            id="stats-1-title"
            className="text-center text-2xl tracking-tight md:text-3xl"
          >
            Platform statistics
          </h2>
          <p className="mt-2 text-center text-sm text-muted-foreground">
            A quick look at the numbers behind our platform.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 text-left sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {stats.map((stat) => {
            const TrendIcon =
              stat.direction === "up" ? MoveUpRight : MoveDownLeft;

            return (
              <article className="stats-1__card" key={stat.label}>
                <TrendIcon
                  aria-hidden="true"
                  className={`mb-8 h-4 w-4 ${stat.toneClass}`}
                />
                <h2 className="flex items-end gap-4 text-4xl tracking-tighter">
                  {stat.value}
                  <span className="text-sm tracking-normal text-muted-foreground">
                    {stat.change}
                  </span>
                </h2>
                <p className="mt-1 text-base leading-relaxed tracking-tight text-muted-foreground">
                  {stat.label}
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
