"use client";
import { useState } from "react";

type Row = { name: string; text: string; time: string; owner: 0 | 1 };

/** The visibility rule, tried by hand: the same six chats as each person really sees them. */
export function WhoSees({ people, roles, rows, pick, count, owner }: { people: string[]; roles: string[]; rows: Row[]; pick: string; count: string; owner: string }) {
  const [me, setMe] = useState(0);
  const mine = (r: Row) => me === 2 || r.owner === me;
  return (
    <div className="st-sees">
      <fieldset className="st-who">
        <legend>{pick}</legend>
        {people.map((p, i) => (
          <label key={p} className={i === me ? "on" : ""}>
            <input type="radio" name="who" checked={i === me} onChange={() => setMe(i)} />
            <b>{p}</b>
            <span>{roles[i]}</span>
          </label>
        ))}
      </fieldset>
      <div className="st-box">
        <p aria-live="polite">{count.replace("{n}", String(rows.filter(mine).length))}</p>
        <ul>
          {rows.map((r) => (
            <li key={r.name} className={mine(r) ? "" : "gone"} aria-hidden={!mine(r)}>
              <div>
                <b>{r.name}</b>
                <time>{r.time}</time>
                <span>{r.text}</span>
                <small>{owner.replace("{name}", people[r.owner])}</small>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
