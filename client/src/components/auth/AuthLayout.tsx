
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import "../../styles/auth.css";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footerText: string;
  footerLink: string;
  footerLinkText: string;
}

const AuthLayout = ({
  title,
  subtitle,
  children,
  footerText,
  footerLink,
  footerLinkText,
}: AuthLayoutProps) => {
  return (
    <main className="auth-page">
      <section className="auth-visual">
        <Link to="/" className="auth-visual-logo">
          EVA<span>.</span>
        </Link>

        <div className="auth-visual-content">
          <span className="auth-eyebrow">ELEGANCE & STYLE</span>

          <h1>
            Style is a way
            <br />
            to say <i>who you are.</i>
          </h1>

          <p>
            Khám phá phong cách riêng, lựa chọn những thiết kế phù hợp
            và tự tin thể hiện cá tính của bạn cùng EVA.
          </p>
        </div>

        <span className="auth-visual-bottom">
          DISCOVER YOUR OWN STYLE
        </span>
      </section>

      <section className="auth-form-section">
        <div className="auth-form-container">
          <Link to="/" className="auth-back-home">
            ← Quay lại trang chủ
          </Link>

          <div className="auth-heading">
            <span className="auth-eyebrow">WELCOME TO EVA</span>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>

          {children}

          <div className="auth-footer">
            {footerText}{" "}
            <Link to={footerLink}>{footerLinkText}</Link>
          </div>
        </div>
      </section>
    </main>
  );
};

export default AuthLayout;
