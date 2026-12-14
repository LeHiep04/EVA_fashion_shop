
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Search,
  ShoppingBag,
  UserRound,
  Menu,
  X,
  LogOut,
  ChevronDown,
  MapPin,
  Sparkles,
  Package,
} from "lucide-react";

import { useCart } from "../../contexts/useCart";
import { useAuth } from "../../contexts/useAuth";
import { shopCategories } from "../../data/shopCategories";
import { useStoreSettings } from "../../contexts/storeSettingsContext";
import StoreBrand from "./StoreBrand";
import { tryOnVisible } from "../../services/tryOnService";
import { formatShippingMoney } from "../../utils/shippingPolicy";

const Header = () => {
  const { totalItems } = useCart();
  const { user, logout, isAuthenticated } = useAuth();
  const { settings, status, shippingPolicy } = useStoreSettings();
  const customAnnouncement = settings.header_announcement.trim();
  const showCustomAnnouncement = customAnnouncement && !/miễn phí vận chuyển/i.test(customAnnouncement);

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [leaving, setLeaving] = useState(false);

  const categoryMenuRef = useRef<HTMLDetailsElement>(null);
  const categoryTriggerRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const categorySlug = pathname === "/products"
    ? new URLSearchParams(search).get("category")
    : null;
  const activeCategory = shopCategories.find(({ slug }) => slug === categorySlug);

  useEffect(() => {
    const menu = categoryMenuRef.current;
    if (!menu) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (menu.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  const closeMenu = () => {
    setMenuOpen(false);
    if (categoryMenuRef.current) categoryMenuRef.current.open = false;
  };

  const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const keyword = searchKeyword.trim();

    if (!keyword) return;

    navigate(`/products?search=${encodeURIComponent(keyword)}`);
    setSearchOpen(false);
    closeMenu();
  };

  const handleLogout = async () => {
    setLogoutError("");
    setLeaving(true);
    try {
      await logout();
      setAccountMenuOpen(false);
      navigate("/");
    } catch { setLogoutError("Chưa thể đăng xuất. Vui lòng thử lại."); }
    finally { setLeaving(false); }
  };

  return (
    <header className="header" aria-busy={status === "loading"}>
      {showCustomAnnouncement ? <div className="header-top store-announcement">{customAnnouncement}</div>
        : shippingPolicy && <div className="header-top store-announcement">
          <Link to="/chinh-sach-van-chuyen">Miễn phí vận chuyển từ {formatShippingMoney(shippingPolicy.threshold)} sau giảm giá</Link>
        </div>}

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
          aria-label={menuOpen ? "Đóng điều hướng" : "Mở điều hướng"}
          aria-expanded={menuOpen}
          aria-controls="main-navigation"
          onClick={() => menuOpen ? closeMenu() : setMenuOpen(true)}
        >
          {menuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>

        <Link to="/" className="logo" onClick={closeMenu}>
          <StoreBrand name={settings.brand_name} logoUrl={settings.logo_url} accent />
          {settings.tagline && <small>{settings.tagline}</small>}
        </Link>

        <nav
          id="main-navigation"
          className={`navigation ${menuOpen ? "navigation-open" : ""}`}
          aria-label="Điều hướng chính"
        >
          <NavLink to="/" onClick={closeMenu}>
            Trang chủ
          </NavLink>

          <NavLink
            to="/products"
            aria-current={activeCategory ? "false" : "page"}
            className={({ isActive }) => isActive && !activeCategory ? "active" : undefined}
            onClick={closeMenu}
          >
            Sản phẩm
          </NavLink>

          <details
            className="category-menu"
            ref={categoryMenuRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                event.currentTarget.open = false;
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                categoryTriggerRef.current?.focus();
              }
            }}
          >
            <summary className="category-trigger" ref={categoryTriggerRef}>
              Danh mục <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <ul className="category-dropdown">
              {shopCategories.map(({ slug, name }) => (
                <li key={slug}>
                  <Link
                    to={`/products?category=${slug}`}
                    aria-current={activeCategory?.slug === slug ? "page" : undefined}
                    onClick={closeMenu}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </details>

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
                aria-label="Tùy chọn tài khoản"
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
                  {user?.vai_tro === "ADMIN" && (
                    <Link
                      to="/admin/products"
                      className="account-dropdown-link"
                      onClick={() => { setAccountMenuOpen(false); closeMenu(); }}
                    >
                      <Package size={18} />
                      <span>Quản lý sản phẩm</span>
                    </Link>
                  )}
                  {user.vai_tro === "CUSTOMER" && <Link to="/profile" className="account-dropdown-link"
                    onClick={() => { setAccountMenuOpen(false); closeMenu(); }}>
                    <UserRound size={16} /> Thông tin tài khoản
                  </Link>}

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
                  {tryOnVisible && user.vai_tro === "CUSTOMER" && <Link to="/try-on/history" className="account-dropdown-link"
                    onClick={() => { setAccountMenuOpen(false); closeMenu(); }}>
                    <Sparkles size={16} /> Lịch sử thử đồ
                  </Link>}

                  <div className="account-dropdown-divider" />

                  <button
                    type="button"
                    className="account-logout"
                    onClick={handleLogout}
                    disabled={leaving}
                  >
                    <LogOut size={16} />
                    Đăng xuất
                  </button>
                  {logoutError && <p className="account-dropdown-link" role="alert">{logoutError}</p>}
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
