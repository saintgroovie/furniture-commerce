import React from "react";

export function OrderPhone({ value }) {
  if (!value) return "Не указано";
  const number = value.replace(/[\s().-]/g, "");
  return /^\+?\d{5,15}$/.test(number)
    ? <a className="inline-link" href={`tel:${number}`}>{value}</a>
    : <span>{value}</span>;
}
