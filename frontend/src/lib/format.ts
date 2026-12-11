const nf = (digits: number) =>
  new Intl.NumberFormat("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const num = (n: number | null | undefined, digits = 0) => (n == null ? "-" : nf(digits).format(n));

export const usd = (n: number | null | undefined) => {
  if (n == null) return "-";
  return "$" + nf(n >= 1 ? 2 : 4).format(n);
};

export const ms = (n: number | null | undefined) => (n == null ? "-" : `${num(n)} ms`);

export const seconds = (n: number | null | undefined) => (n == null ? "-" : `${num(n / 1000, 1)} dtk`);
