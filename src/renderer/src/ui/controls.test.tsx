// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JARVISField, JARVISSearchableSelect, JARVISSelect, JARVISSelectItem } from "./controls";

afterEach(cleanup);

describe("JARVISField", () => {
  it("renders a labeled field with a hint", () => {
    render(
      <JARVISField label="Name" hint="Optional">
        <input aria-label="Name" />
      </JARVISField>,
    );

    expect(screen.getByText("Name")).toBeTruthy();
    expect(screen.getByText("Optional")).toBeTruthy();
    expect(screen.getByLabelText("Name")).toBeTruthy();
  });
});

describe("JARVISSelect", () => {
  it("selects an option through the shared primitive", async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(
      <JARVISSelect value="a" onValueChange={onValueChange} placeholder="Choose" ariaLabel="Choice">
        <JARVISSelectItem value="a">Option A</JARVISSelectItem>
        <JARVISSelectItem value="b">Option B</JARVISSelectItem>
      </JARVISSelect>,
    );

    await user.click(screen.getByRole("combobox", { name: "Choice" }));
    await user.click(screen.getByRole("option", { name: "Option B" }));

    expect(onValueChange).toHaveBeenCalledWith("b");
  });

  it("keeps the trigger disabled when requested", () => {
    render(
      <JARVISSelect value="a" onValueChange={vi.fn()} placeholder="Choose" ariaLabel="Choice" disabled>
        <JARVISSelectItem value="a">Option A</JARVISSelectItem>
      </JARVISSelect>,
    );

    expect(screen.getByRole("combobox", { name: "Choice" }).hasAttribute("disabled")).toBe(true);
  });
});

describe("JARVISSearchableSelect", () => {
  it("confirms an option from the visible results using the keyboard", async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(
      <JARVISSearchableSelect
        value="old"
        onValueChange={onValueChange}
        options={[{ value: "old", label: "Old option" }, { value: "new", label: "New option" }]}
        placeholder="Choose"
        searchPlaceholder="Search"
        emptyLabel="No results"
        ariaLabel="Choice"
      />,
    );

    const trigger = screen.getByRole("button", { name: "Choice" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const search = screen.getByRole("combobox", { name: "Search" });
    expect(search).toBe(document.activeElement);
    await user.type(search, "missing{Enter}");
    expect(screen.getByRole("status").textContent).toBe("No results");
    expect(search.hasAttribute("aria-activedescendant")).toBe(false);
    expect(onValueChange).not.toHaveBeenCalled();

    await user.clear(search);
    await user.type(search, "new");
    expect(search.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { name: "New option" }).id);
    await user.keyboard("{Enter}");
    expect(onValueChange.mock.calls).toEqual([["new"]]);
    expect(trigger).toBe(document.activeElement);
  });
});
