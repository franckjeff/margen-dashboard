import { EMAIL_PATTERN } from "./email";

const GOOD = ["name@example.com", "first.last+club@sub.example.co.nz"];
const BAD = ["", "name", "name@", "@example.com", "name@example", "name@exa mple.com", "two@@example.com", "a@b@example.com"];

describe("email addresses", () => {
  // As the browser reads an <input pattern>: against the whole value.
  const pattern = new RegExp(`^(?:${EMAIL_PATTERN})$`);

  it("accepts full addresses", () => {
    for (const email of GOOD) expect(pattern.test(email), email).toBe(true);
  });

  it("refuses anything else", () => {
    for (const email of BAD) expect(pattern.test(email), email).toBe(false);
  });
});
