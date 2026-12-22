"use client";

import React from "react";
import Link from "next/link";
import { ChromedMark } from "../icons";

/** Loading screen and login / signup screen shown while the app is not signed in. */
export function LockScreen(p: {
  loading?: boolean;
  authMode: "login" | "signup";
  name: string;
  setName: (v: string) => void;
  accessKey: string;
  setAccessKey: (v: string) => void;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  loginErr: string;
  onSubmit: (e: React.FormEvent) => void;
  onSwitch: () => void;
}) {
  if (p.loading) {
    return (
      <div className="lock">
        <div className="box">
          <ChromedMark size={64} />
          <h1>chromed</h1>
          <p>loading…</p>
        </div>
      </div>
    );
  }
  const signup = p.authMode === "signup";
  return (
    <div className="lock">
      <form className="box" onSubmit={p.onSubmit}>
        <ChromedMark size={64} />
        <h1>chromed <span className="tag-beta">BETA</span></h1>
        <p>{signup ? "make an account with your beta key." : "log in to your account."}</p>
        {signup && (
          <div className="field">
            <input className="inp" value={p.name} onChange={(e) => p.setName(e.target.value)} placeholder="name (optional)" autoComplete="name" />
          </div>
        )}
        {signup && (
          <>
            <div className="field">
              <input
                className="inp mono"
                value={p.accessKey}
                onChange={(e) => p.setAccessKey(e.target.value.toUpperCase())}
                placeholder="beta access key (CHRM-XXXX-XXXX-XXXX)"
                autoComplete="off"
                required
              />
            </div>
            <p style={{ fontSize: 12, color: "var(--dim)", marginBottom: 10 }}>Chromed beta is invite only. Your key starts with CHRM-.</p>
          </>
        )}
        <div className="field">
          <input className="inp" type="email" value={p.email} onChange={(e) => p.setEmail(e.target.value)} placeholder="email" autoComplete="email" autoFocus required />
        </div>
        <div className="field">
          <input
            className="inp"
            type="password"
            value={p.password}
            onChange={(e) => p.setPassword(e.target.value)}
            placeholder={signup ? "password (8+ characters)" : "password"}
            autoComplete={signup ? "new-password" : "current-password"}
            required
          />
        </div>
        {p.loginErr && <p className="err" style={{ marginBottom: 10 }}>{p.loginErr}</p>}
        <button className="btn pri" style={{ width: "100%", justifyContent: "center" }} type="submit">
          {signup ? "create account" : "log in"}
        </button>
        <button
          type="button"
          className="lock-back"
          style={{ background: "none", border: 0, display: "block", width: "100%", textAlign: "center", marginTop: 12 }}
          onClick={p.onSwitch}
        >
          {signup ? "already have an account? log in" : "new here? make an account"}
        </button>
        <Link href="/" className="lock-back">back to home</Link>
      </form>
    </div>
  );
}
