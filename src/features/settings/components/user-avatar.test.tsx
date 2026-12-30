import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UserAvatar } from "./user-avatar";

describe("UserAvatar", () => {
  it("scales fallback initial font size dynamically with avatar size", () => {
    const { container, rerender } = render(
      <UserAvatar name="书桌" email="desk@example.com" size={60} />,
    );
    const outer = container.firstElementChild as HTMLElement;
    const large = container.querySelector(".user-avatar-fallback") as HTMLElement;
    expect(outer.style.width).toBe("60px");
    expect(outer.style.height).toBe("60px");
    expect(large).toHaveTextContent("书");
    expect(large.style.fontSize).toBe("25px");

    rerender(<UserAvatar name={null} email="alice@example.com" size={20} />);
    const small = container.querySelector(".user-avatar-fallback") as HTMLElement;
    expect(small).toHaveTextContent("A");
    expect(small.style.fontSize).toBe("11px");
  });

  it("keeps persistent initial fallback beneath the image, reveals on load, and falls back on error", () => {
    const { container } = render(
      <UserAvatar
        userId="owner"
        name="小林"
        email="lin@example.com"
        avatarUrl="/api/avatar?v=0123456789ab"
        size={44}
      />,
    );
    const fallback = container.querySelector(".user-avatar-fallback") as HTMLElement;
    const img = container.querySelector("img") as HTMLImageElement;
    expect(fallback).toHaveTextContent("小");
    expect(fallback.style.fontSize).toBe("18px");
    expect(img).toHaveAttribute("src", "/api/avatar?v=0123456789ab&expectedUserId=owner");
    expect(img).toHaveClass("opacity-0");

    fireEvent.load(img);
    expect(img).toHaveClass("opacity-100");

    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".user-avatar-fallback")).toHaveTextContent("小");
  });

  it("rejects unsafe relative paths and renders only the fallback initial", () => {
    const { container } = render(
      <UserAvatar name="小林" email="lin@example.com" avatarUrl="/api/export" size={32} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".user-avatar-fallback")).toHaveTextContent("小");
  });
});
