import { CHAPTERS, type Card, type CityBundle } from "../../../shared/types";
import { sortedCards } from "../../lib/story";

interface Props {
  bundle: CityBundle;
  cards: Card[];
  onShow: (pinKey: string) => void;
}

export function CardList({ bundle, cards, onShow }: Props) {
  return (
    <ul className="card-list">
      {cards.map((card) => (
        <li key={card.key}>
          <h4>{card.title}</h4>
          <p>{card.summary}</p>
          <p className="fine">
            <a href={card.source.url} target="_blank" rel="noreferrer">
              {card.source.publisher}
            </a>
            {card.pinKey && bundle.pins.some((p) => p.key === card.pinKey) && (
              <button
                type="button"
                className="text-button"
                onClick={() => onShow(card.pinKey!)}
              >
                Show on map
                <span className="sr-only">: {card.title}</span>
              </button>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function AllCards({ bundle, onShow }: Omit<Props, "cards">) {
  return (
    <>
      {CHAPTERS.map(({ id, label }) => {
        const cards = sortedCards(bundle.cards.filter((c) => c.chapter === id));
        if (!cards.length) return null;
        return (
          <section key={id} className="sheet-section">
            <h3>{label}</h3>
            <CardList bundle={bundle} cards={cards} onShow={onShow} />
          </section>
        );
      })}
    </>
  );
}
