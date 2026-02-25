"use client";

import { useState, useEffect, useCallback } from "react";
import { ERC725 } from "@erc725/erc725.js";
import erc725schema from "@erc725/erc725.js/schemas/LSP3ProfileMetadata.json";
import { createClientUPProvider } from "@lukso/up-provider";
import makeBlockie from "ethereum-blockies-base64";
import Image from "next/image";

// Load web components
let wcPromise: Promise<unknown> | null = null;
if (typeof window !== "undefined") {
  wcPromise = import("@lukso/web-components");
}

const IPFS_GATEWAY = "https://api.universalprofile.cloud/ipfs/";
const RPC_MAINNET = "https://rpc.mainnet.lukso.network";
const ENVIO_URL = "https://envio.lukso-mainnet.universal.tech/v1/graphql";

interface ProfileData {
  name: string;
  description: string;
  avatar: string;
  background: string;
  address: string;
  followers: number;
}

async function resolveAddress(input: string): Promise<string> {
  if (input.startsWith("0x") && input.length === 42) return input;
  // Try username resolve via Envio
  const res = await fetch(ENVIO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `query { Profile(where: {name: {_eq: "${input}"}}) { id name } }`,
    }),
  });
  const data = await res.json();
  const profiles = data?.data?.Profile;
  if (profiles && profiles.length > 0) return profiles[0].id;
  throw new Error(`Username "${input}" not found`);
}

async function fetchFollowers(address: string): Promise<number> {
  const res = await fetch(ENVIO_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `query { Follow_aggregate(where: {followee: {_eq: "${address.toLowerCase()}"}}) { aggregate { count } } }`,
    }),
  });
  const data = await res.json();
  return data?.data?.Follow_aggregate?.aggregate?.count ?? 0;
}

async function fetchProfile(address: string): Promise<ProfileData> {
  const config = { ipfsGateway: IPFS_GATEWAY };
  const erc725 = new ERC725(erc725schema as never, address, RPC_MAINNET, config);
  const [fetchedData, followers] = await Promise.all([
    erc725.fetchData("LSP3Profile"),
    fetchFollowers(address),
  ]);

  const lsp3 =
    fetchedData?.value &&
    typeof fetchedData.value === "object" &&
    "LSP3Profile" in fetchedData.value
      ? (fetchedData.value as { LSP3Profile: { name?: string; description?: string; profileImage?: { url: string }[]; backgroundImage?: { url: string }[] } }).LSP3Profile
      : null;

  const resolveIpfs = (url?: string) =>
    url ? url.replace("ipfs://", IPFS_GATEWAY) : "";

  return {
    name: lsp3?.name || "",
    description: lsp3?.description || "",
    avatar: resolveIpfs(lsp3?.profileImage?.[0]?.url) || makeBlockie(address),
    background: resolveIpfs(lsp3?.backgroundImage?.[0]?.url) || "",
    address,
    followers,
  };
}

export function ProfileViewer() {
  const [mounted, setMounted] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);

  // Load web components
  useEffect(() => {
    wcPromise?.then(() => setMounted(true));
  }, []);

  // Try to connect via UP Provider (Grid context)
  useEffect(() => {
    try {
      const provider = createClientUPProvider();
      provider.request({ method: "eth_requestAccounts" }).then((accounts: unknown) => {
        const addrs = accounts as string[];
        if (addrs && addrs.length > 0) {
          setConnectedAddress(addrs[0]);
          setInput(addrs[0]);
          handleLookup(addrs[0]);
        }
      }).catch(() => {/* not in Grid context, ignore */});
    } catch {
      // Not in Grid context
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLookup = useCallback(async (value?: string) => {
    const query = (value ?? input).trim();
    if (!query) return;
    setLoading(true);
    setError("");
    setProfile(null);
    try {
      const address = await resolveAddress(query);
      const data = await fetchProfile(address);
      setProfile(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [input]);

  if (!mounted) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#FE005B] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col">
      {/* Header */}
      <div className="px-4 pt-6 pb-4 text-center">
        <h1 className="text-xl font-bold text-white">
          <span className="text-[#FE005B]">LUKSO</span> Profile Viewer
        </h1>
        <p className="text-xs text-gray-500 mt-1">Enter a UP address or username</p>
      </div>

      {/* Search bar */}
      <div className="px-4 pb-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleLookup()}
            placeholder="0x... or username"
            className="flex-1 bg-[#1a1a1a] border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#FE005B] transition-colors"
          />
          <button
            onClick={() => handleLookup()}
            disabled={loading}
            className="px-4 py-2 bg-[#FE005B] text-white text-sm font-semibold rounded-lg hover:bg-[#cc004a] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {loading ? "..." : "View"}
          </button>
        </div>
        {connectedAddress && (
          <p className="text-xs text-gray-500 mt-1 text-center">
            Connected: {connectedAddress.slice(0, 6)}...{connectedAddress.slice(-4)}
          </p>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mb-4 p-3 bg-red-950/40 border border-red-800/40 rounded-lg text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="mx-4 animate-pulse">
          <div className="h-24 bg-gray-800 rounded-t-xl" />
          <div className="bg-[#111] rounded-b-xl p-4 space-y-3">
            <div className="flex items-end gap-3 -mt-10 mb-4">
              <div className="w-16 h-16 rounded-full bg-gray-700 border-2 border-[#0a0a0a]" />
            </div>
            <div className="h-4 bg-gray-700 rounded w-1/3" />
            <div className="h-3 bg-gray-800 rounded w-2/3" />
            <div className="h-3 bg-gray-800 rounded w-1/2" />
          </div>
        </div>
      )}

      {/* Profile card */}
      {profile && !loading && (
        <div className="mx-4 rounded-xl overflow-hidden border border-gray-800">
          {/* Background */}
          <div
            className="h-24 bg-gradient-to-br from-[#FE005B]/20 to-purple-900/20"
            style={
              profile.background
                ? { backgroundImage: `url(${profile.background})`, backgroundSize: "cover", backgroundPosition: "center" }
                : {}
            }
          />
          {/* Profile info */}
          <div className="bg-[#111] p-4">
            {/* Avatar row */}
            <div className="flex items-end gap-3 -mt-10 mb-3">
              <div className="w-16 h-16 rounded-full border-2 border-[#FE005B] overflow-hidden flex-shrink-0 bg-gray-800">
                <Image
                  src={profile.avatar}
                  alt={profile.name || profile.address}
                  width={64}
                  height={64}
                  className="w-full h-full object-cover"
                  unoptimized
                />
              </div>
            </div>

            {/* Name */}
            <div className="font-bold text-lg text-white leading-tight">
              {profile.name || "Unnamed Profile"}
            </div>

            {/* Address */}
            <div className="font-mono text-xs text-gray-500 mt-0.5 break-all">
              {profile.address}
            </div>

            {/* Description */}
            {profile.description && (
              <p className="text-sm text-gray-400 mt-2 leading-relaxed line-clamp-3">
                {profile.description}
              </p>
            )}

            {/* Followers */}
            <div className="flex items-center gap-1.5 mt-3 text-sm text-gray-400">
              <svg className="w-4 h-4 text-[#FE005B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span className="font-semibold text-white">{profile.followers.toLocaleString()}</span>
              <span>followers</span>
            </div>

            {/* View on UE link */}
            <a
              href={`https://universaleverything.io/${profile.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 mt-3 text-xs text-[#FE005B] hover:underline"
            >
              View on Universal Everything ↗
            </a>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!profile && !loading && !error && (
        <div className="flex-1 flex items-center justify-center text-gray-600 text-sm px-4 text-center">
          Enter a Universal Profile address or username above
        </div>
      )}

      <div className="pb-4" />
    </div>
  );
}
