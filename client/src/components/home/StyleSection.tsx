import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { shopStyles } from "../../data/shopStyles";
import "../../styles/style-section.css";

export default function StyleSection() {
  return (
    <section
      id="phong-cach"
      className="section container style-section"
      aria-labelledby="style-heading"
      tabIndex={-1}
    >
      <div className="section-heading">
        <h2 id="style-heading">Khám phá phong cách</h2>
      </div>

      <div className="styles-grid">
        {shopStyles.map((style) => {
          const destination = `/products?style=${style.slug}`;

          return (
            <article className="style-card" key={style.slug}>
              <Link
                to={destination}
                className="style-card-image"
                aria-label={`Khám phá sản phẩm phong cách ${style.name}`}
              >
                <img src={style.image} alt="" loading="lazy" />
              </Link>
              <div className="style-card-content">
                <h3>{style.name}</h3>
                <span className="style-card-subtitle">{style.subtitle}</span>
                <p>{style.description}</p>
                <Link to={destination} className="text-link">
                  Khám phá sản phẩm <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
