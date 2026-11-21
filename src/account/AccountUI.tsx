/**
 * Interface du compte : connexion / inscription / mot de passe oublié, bouton de compte de l'accueil,
 * page de profil (niveau, succès, historique) et bilan de fin de partie (XP, succès débloqués).
 */
import { useEffect, useState } from "react";
import { Crenels } from "../ui/Crenels";
import { MeepleIcon } from "../ui/Meeple";
import { colorHex } from "../ui/players";
import {
  type GameRecord, type Reward, fetchHistory, fetchTotals, rename, sendPasswordReset, signIn, signOut, signUp, startAccount,
  updatePassword, useAccount,
} from "./account";
import { ACHIEVEMENTS, levelOf } from "./progress";

type Mode = "signin" | "signup" | "forgot";

/** Fenêtre de connexion (ou de nouveau mot de passe, au retour du lien « oublié »). */
export function AccountDialog({ onClose, initial = "signin" }: { onClose: () => void; initial?: Mode }) {
  const account = useAccount();
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { void startAccount(); }, []);
  // Connecté : la fenêtre a fait son travail.
  useEffect(() => { if (account.status === "in" && !account.recovery) onClose(); }, [account.status, account.recovery, onClose]);

  const run = async (e: React.FormEvent, job: () => Promise<string | null>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await job());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (account.recovery) {
    return (
      <Dialog title="Nouveau mot de passe" onClose={onClose}>
        <form className="account-form" onSubmit={(e) => run(e, async () => { await updatePassword(password); onClose(); return null; })}>
          <label><span>Nouveau mot de passe</span>
            <input type="password" autoComplete="new-password" minLength={6} required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary big" type="submit" disabled={busy}>Enregistrer</button>
        </form>
      </Dialog>
    );
  }

  const title = mode === "signup" ? "Créer un compte" : mode === "forgot" ? "Mot de passe oublié" : "Se connecter";
  return (
    <Dialog title={title} onClose={onClose}>
      {mode !== "forgot" && (
        <div className="account-tabs" role="tablist">
          <button role="tab" aria-selected={mode === "signin"} className={mode === "signin" ? "on" : ""} onClick={() => { setMode("signin"); setError(null); setNotice(null); }}>Connexion</button>
          <button role="tab" aria-selected={mode === "signup"} className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setError(null); setNotice(null); }}>Nouveau compte</button>
        </div>
      )}
      <p className="muted small">Facultatif : un compte garde l'historique de vos parties, votre XP et vos succès.</p>
      <form className="account-form" onSubmit={(e) => run(e, async () => {
        if (mode === "signin") { await signIn(email, password); return null; }
        if (mode === "signup") {
          const confirm = await signUp(email, password, name);
          return confirm ? `Un lien de confirmation a été envoyé à ${email}. Ouvrez-le, puis connectez-vous.` : null;
        }
        await sendPasswordReset(email);
        return `Si un compte existe pour ${email}, un lien pour choisir un nouveau mot de passe vient d'être envoyé.`;
      })}>
        {mode === "signup" && (
          <label><span>Nom de joueur</span>
            <input autoComplete="nickname" maxLength={20} required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label><span>E-mail</span>
          <input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== "forgot" && (
          <label><span>Mot de passe</span>
            <input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={6} required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <button className="primary big" type="submit" disabled={busy}>
          {busy ? "Un instant…" : mode === "signup" ? "Créer le compte" : mode === "forgot" ? "Envoyer le lien" : "Se connecter"}
        </button>
        {mode === "signin" && <button type="button" className="link" onClick={() => { setMode("forgot"); setError(null); }}>Mot de passe oublié ?</button>}
        {mode === "forgot" && <button type="button" className="link" onClick={() => { setMode("signin"); setError(null); setNotice(null); }}>Retour à la connexion</button>}
      </form>
    </Dialog>
  );
}

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={onClose}>
      <div className="dialog account" onClick={(e) => e.stopPropagation()}>
        <header className="account-head">
          <h2 id="account-title">{title}</h2>
          <button className="dialog-close" onClick={onClose} aria-label="Fermer">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Barre de niveau : niveau, et XP vers le suivant. */
export function LevelBar({ xp, gained = 0 }: { xp: number; gained?: number }) {
  const { level, into, need } = levelOf(xp);
  const before = Math.max(0, into - gained);
  return (
    <div className="level">
      <span className="level-badge" aria-label={`Niveau ${level}`}>{level}</span>
      <div className="level-track" role="progressbar" aria-valuemin={0} aria-valuemax={need} aria-valuenow={into} aria-label="XP vers le niveau suivant">
        <span className="level-old" style={{ width: `${(before / need) * 100}%` }} />
        <span className="level-new" style={{ left: `${(before / need) * 100}%`, width: `${((into - before) / need) * 100}%` }} />
      </div>
      <span className="level-text small muted">{into} / {need} XP</span>
    </div>
  );
}

/** Bouton de compte de l'accueil : se connecter, ou son nom et son niveau. */
export function AccountButton({ onProfile }: { onProfile: () => void }) {
  const account = useAccount();
  const [dialog, setDialog] = useState(false);
  if (account.status === "loading") return <span className="account-chip muted small">Compte…</span>;
  return (
    <>
      {account.status === "in" ? (
        <button className="account-chip" onClick={onProfile} title="Profil, succès et historique">
          <span className="level-badge small-badge">{levelOf(account.xp).level}</span>
          <span>{account.name ?? account.email}</span>
        </button>
      ) : (
        <button className="account-chip" onClick={() => setDialog(true)}>Se connecter</button>
      )}
      {dialog && <AccountDialog onClose={() => setDialog(false)} />}
    </>
  );
}

const MODE_LABEL = { ia: "Contre l'IA", local: "Même écran", online: "En ligne" } as const;
const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Page de profil : nom, niveau, succès, historique des parties. */
export function Profile({ onBack }: { onBack: () => void }) {
  const account = useAccount();
  const [history, setHistory] = useState<GameRecord[] | null>(null);
  const [totals, setTotals] = useState<{ games: number; wins: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  useEffect(() => {
    if (account.status !== "in") return;
    fetchHistory().then(setHistory, (e: Error) => setError(e.message));
    fetchTotals().then(setTotals, () => {});
  }, [account.status, account.xp]);
  useEffect(() => { if (account.status === "out") onBack(); }, [account.status, onBack]);

  return (
    <main className="setup profile">
      <div className="setup-card profile-card">
        <header>
          {editing ? (
            <form className="rename" onSubmit={(e) => { e.preventDefault(); void rename(name).then(() => setEditing(false), (err: Error) => setError(err.message)); }}>
              <input value={name} maxLength={20} autoFocus required onChange={(e) => setName(e.target.value)} aria-label="Nom de joueur" />
              <button type="submit" className="primary">OK</button>
              <button type="button" onClick={() => setEditing(false)}>Annuler</button>
            </form>
          ) : (
            <h1>{account.name ?? "Profil"} <button className="link small" onClick={() => { setName(account.name ?? ""); setEditing(true); }}>renommer</button></h1>
          )}
          <Crenels width={144} />
        </header>
        <p className="muted small">{account.email}</p>
        <LevelBar xp={account.xp} />
        <p className="profile-totals">
          <span><strong>{account.xp}</strong> XP</span>
          {totals && <span><strong>{totals.games}</strong> partie{totals.games > 1 ? "s" : ""}</span>}
          {totals && <span><strong>{totals.wins}</strong> victoire{totals.wins > 1 ? "s" : ""}</span>}
        </p>

        <section>
          <h2>Succès <span className="muted small">{account.achievements.size} / {ACHIEVEMENTS.length}</span></h2>
          <ul className="achievements">
            {ACHIEVEMENTS.map((a) => {
              const got = account.achievements.has(a.code);
              return (
                <li key={a.code} className={got ? "got" : ""} title={a.description}>
                  <span className="ach-icon" aria-hidden="true">{got ? "★" : "☆"}</span>
                  <span><strong>{a.title}</strong><span className="muted small">{a.description}</span></span>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2>Dernières parties</h2>
          {error && <p className="error">{error}</p>}
          {!history && !error && <p className="muted">Chargement…</p>}
          {history?.length === 0 && <p className="muted">Aucune partie terminée pour l'instant.</p>}
          {!!history?.length && (
            <ol className="history">
              {history.map((g) => (
                <li key={g.id}>
                  <span className={`history-rank${g.rank === 1 ? " first" : ""}`}>{g.rank}<sup>{g.rank === 1 ? "er" : "e"}</sup></span>
                  <span className="history-main">
                    <span className="history-players">
                      {g.players.map((p, i) => (
                        <span key={i} className={i === g.my_seat ? "me" : ""}>
                          <MeepleIcon color={colorHex(p.color)} size={13} />{p.name} {p.score}
                        </span>
                      ))}
                    </span>
                    <span className="muted small">{MODE_LABEL[g.mode]} · {dateFmt.format(new Date(g.played_at))}
                      {g.achievements.length > 0 && ` · ★ ${g.achievements.map((c) => ACHIEVEMENTS.find((a) => a.code === c)?.title ?? c).join(", ")}`}</span>
                  </span>
                  <span className="history-xp">+{g.xp} XP</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="setup-actions">
          <button onClick={onBack}>Accueil</button>
          <button onClick={() => void signOut()}>Se déconnecter</button>
        </div>
      </div>
    </main>
  );
}

/** Bilan de la partie dans l'écran de fin : XP gagnée, niveau, succès débloqués. */
export function RewardPanel({ reward, pending }: { reward: Reward | null; pending: boolean }) {
  const account = useAccount();
  const [dialog, setDialog] = useState(false);
  if (account.status === "out") {
    return (
      <div className="reward reward-out">
        <span className="muted small">Avec un compte, cette partie compterait pour votre XP et vos succès.</span>
        <button className="link small" onClick={() => setDialog(true)}>Se connecter</button>
        {dialog && <AccountDialog onClose={() => setDialog(false)} />}
      </div>
    );
  }
  if (!reward) return pending ? <div className="reward muted small">Enregistrement de la partie…</div> : null;
  const up = reward.after.level > reward.before.level;
  return (
    <div className="reward" aria-live="polite">
      <p className="reward-xp"><strong>+{reward.xp} XP</strong>{up && <span className="level-up">Niveau {reward.after.level} !</span>}</p>
      <LevelBar xp={account.xp} gained={up ? reward.after.into : reward.xp} />
      {reward.achievements.length > 0 && (
        <ul className="reward-ach">
          {reward.achievements.map((a) => (
            <li key={a.code}><span className="ach-icon" aria-hidden="true">★</span><strong>{a.title}</strong> <span className="muted small">{a.description}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}
