import { Link } from "react-router";
import { useCategories } from "@/api/hooks";

export function Footer() {
  const categories = useCategories();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div>
            <span className="wordmark">Varno</span>
            <p>Watches and the things that look after them. Designed to be worn daily.</p>
          </div>
          <nav aria-label="Shop">
            <h2>Shop</h2>
            <ul>
              {(categories.data ?? []).map((c) => (
                <li key={c.id}>
                  <Link to={`/c/${c.slug}`}>{c.name}</Link>
                </li>
              ))}
              <li>
                <Link to="/collections">Collections</Link>
              </li>
              <li>
                <Link to="/guide/straps-and-sizing">Strap and size guide</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Account">
            <h2>Account</h2>
            <ul>
              <li>
                <Link to="/account">Your account</Link>
              </li>
              <li>
                <Link to="/account/orders">Orders</Link>
              </li>
              <li>
                <Link to="/cart">Cart</Link>
              </li>
            </ul>
          </nav>
        </div>
        <p className="footer__legal">Prices in USD and include tax. This is a demo store; no real payments are taken.</p>
      </div>
    </footer>
  );
}
