export function sandboxDestination(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.origin !== "https://checkout.stripe.com" ||
      url.username ||
      url.password ||
      !/^\/[cg]\/pay\/cs_test_[a-zA-Z0-9]+$/.test(url.pathname)
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
