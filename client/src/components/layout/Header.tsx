/**
 * [File]: Header.tsx
 * [Khu vực]: Layout Dùng chung
 * [Mô tả]: Thanh đầu trang: thông báo động, logo, dropdown danh mục, ô tìm kiếm, menu tài khoản và badge giỏ hàng
 * [Hàm / Thành phần chính]: Header, categoryMenuRef, categoryTriggerRef, navigate, categoryParam, activeCategory, menu, closeOnOutsideClick
 */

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
  LayoutDashboard,
  Sparkles,
} from "lucide-react";

import { useCart } from "../../contexts/useCart";
import { useAuth } from "../../contexts/useAuth";
import { useStoreSettings } from "../../contexts/store-settings-context";
import { getActiveCategories } from "../../services/categoryService";
import type { Category } from "../../types/category";

const Header = () => {
  const { totalItems } = useCart();
  const { user, logout, isAuthenticated } = useAuth();
  const { settings } = useStoreSettings();

  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  const categoryMenuRef = useRef<HTMLDetailsElement>(null);
  const categoryTriggerRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const categoryParam = pathname === "/products"
    ? new URLSearchParams(search).get("category")
    : null;
  const activeCategory = categories.find(
    ({ ma_dm }) => String(ma_dm) === categoryParam
  );

  useEffect(() => {
    let mounted = true;

    getActiveCategories()
      .then((data) => {
        if (mounted) {
          setCategories(data);
        }
      })
      .catch((err) => {
        console.error("Load header categories error:", err);
      });

    return () => {
      mounted = false;
    };
  }, []);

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

  const handleLogout = () => {
    logout();
    setAccountMenuOpen(false);
    navigate("/");
  };

  const brandName = settings.ten_thuong_hieu?.trim() || "EVA";
  const tagline = settings.tagline?.trim() || "Thanh lịch & phong cách";
  const headerNotice = settings.thong_bao_header?.trim();
  const hasImageLogo =
    Boolean(settings.url_logo?.trim()) && failedLogoUrl !== settings.url_logo;

  return (
    <header className="header">
      {headerNotice && (
        <div className="header-top">
          {headerNotice}
        </div>
      )}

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
          {hasImageLogo ? (
            <img
              src={settings.url_logo}
              alt={brandName}
              className="logo-image"
              onError={() => setFailedLogoUrl(settings.url_logo)}
            />
          ) : (
            <>
              {brandName}<span>.</span>
              {tagline && <small>{tagline.toUpperCase()}</small>}
            </>
          )}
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
              {categories.length > 0 ? (
                categories.map((cat) => (
                  <li key={cat.ma_dm}>
                    <Link
                      to={`/products?category=${cat.ma_dm}`}
                      aria-current={
                        activeCategory?.ma_dm === cat.ma_dm ? "page" : undefined
                      }
                      onClick={closeMenu}
                    >
                      {cat.ten_dm}
                    </Link>
                  </li>
                ))
              ) : (
                <li>
                  <Link to="/products" onClick={closeMenu}>
                    Tất cả sản phẩm
                  </Link>
                </li>
              )}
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
                {user.anh_dai_dien ? (
                  <img
                    src={user.anh_dai_dien}
                    alt="Avatar"
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      objectFit: "cover",
                    }}
                  />
                ) : (
                  <UserRound size={20} />
                )}
                <span className="account-name">
                  {user.ho_ten || user.email}
                </span>
                <ChevronDown size={15} />
              </button>

              {accountMenuOpen && (
                <div className="account-dropdown">
                  <div className="account-dropdown-info">
                    <strong>{user.ho_ten || (user.vai_tro === "ADMIN" ? "Quản trị viên" : "Khách hàng")}</strong>
                    <span>{user.email}</span>
                  </div>

                  <Link
                    to="/profile"
                    className="account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      closeMenu();
                    }}
                  >
                    <UserRound size={16} />
                    Thông tin tài khoản
                  </Link>

                  {user.vai_tro === "ADMIN" && (
                    <Link
                      to="/admin/products"
                      className="account-dropdown-link"
                      style={{ fontWeight: "600", color: "#b45309" }}
                      onClick={() => {
                        setAccountMenuOpen(false);
                        closeMenu();
                      }}
                    >
                      <LayoutDashboard size={16} />
                      Quản lý sản phẩm (Admin)
                    </Link>
                  )}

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

                  <Link
                    to="/try-on-history"
                    className="account-dropdown-link"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      closeMenu();
                    }}
                  >
                    <Sparkles size={16} />
                    Lịch sử thử đồ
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
