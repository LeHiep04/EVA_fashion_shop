
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  UserRound,
  Menu,
  X,
  LogOut,
  ChevronDown,
  MapPin,
} from "lucide-react";

import { useCart } from "../../contexts/useCart";
import { useAuth } from "../../contexts/useAuth";

const Header = () => {
  const { totalItems } = useCart();
  const { user, logout, isAuthenticated } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const navigate = useNavigate();

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const keyword = searchKeyword.trim();

    if (!keyword) return;

    navigate(`/products?search=${encodeURIComponent(keyword)}`);
    setSearchOpen(false);
  };

  const closeMenu = () => setMenuOpen(false);

  const handleLogout = () => {
    logout();
    setAccountMenuOpen(false);
    navigate("/");
  };

  return (
    <header className="header">
      <div className="header-top">
        Miễn phí vận chuyển cho đơn hàng từ 500.000đ
      </div>

      <div className="header-main">
        {searchOpen && (
          <form className="header-search-form" onSubmit={handleSearch}>
            <input
              type="text"
              value={searchKeyword}
              onChange={(event) => setSearchKeyword(event.target.value)}
              placeholder="Bạn đang tìm sản phẩm nào?"
              autoFocus
            />

            <button type="submit" aria-label="Tìm kiếm sản phẩm">
              <Search size={18} />
            </button>
          </form>
        )}

        <button
          type="button"
          className="mobile-menu"
          aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        <Link to="/" className="logo" onClick={closeMenu}>
          EVA<span>.</span>
          <small>ELEGANCE & STYLE</small>
        </Link>

        <nav className={`navigation ${menuOpen ? "navigation-open" : ""}`}>
          <NavLink to="/" onClick={closeMenu}>
            Trang chủ
          </NavLink>

          <NavLink to="/products" onClick={closeMenu}>
            Sản phẩm
          </NavLink>

          <NavLink to="/styles" onClick={closeMenu}>
            Khám phá phong cách
          </NavLink>

          <NavLink to="/about" onClick={closeMenu}>
            Giới thiệu
          </NavLink>
        </nav>

        <div className="header-actions">
          <button
            type="button"
            aria-label="Tìm kiếm"
            onClick={() => setSearchOpen((prev) => !prev)}
          >
            {searchOpen ? <X size={21} /> : <Search size={21} />}
          </button>

          {isAuthenticated && user ? (
            <div className="account-menu">
              <button
                type="button"
                className="account-trigger"
                aria-label="Menu tài khoản"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
              >
                <UserRound size={20} />
                <span className="account-name">
                  {user.ho_ten || user.email}
                </span>
                <ChevronDown size={15} />
              </button>

              {accountMenuOpen && (
                <div className="account-dropdown">
                  <div className="account-dropdown-info">
                    <strong>{user.ho_ten || "Khách hàng"}</strong>
                    <span>{user.email}</span>
                  </div>

                  <Link
                    to="/addresses"
                    className="account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      closeMenu();
                    }}
                  >
                    <MapPin size={16} />
                    Sổ địa chỉ
                  </Link>

                  <Link
                    to="/orders"
                    className="account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      closeMenu();
                    }}
                  >
                    <ShoppingBag size={16} />
                    Đơn hàng của tôi
                  </Link>
                  

                  <div className="account-dropdown-divider" />

                  <button
                    type="button"
                    className="account-logout"
                    onClick={handleLogout}
                  >
                    <LogOut size={16} />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" aria-label="Đăng nhập">
              <UserRound size={21} />
            </Link>
          )}

          <Link
            to="/cart"
            aria-label={`Giỏ hàng, ${totalItems} sản phẩm`}
            className="header-cart-link"
          >
            <ShoppingBag size={21} />

            {totalItems > 0 && (
              <span className="cart-count">{totalItems}</span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
};

export default Header;
