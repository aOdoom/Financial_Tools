/* home.js — the pill row switches which tool the preview card describes. */
(function () {
  "use strict";

  const tools = {
    budget: {
      icon: "💰", badge: "Everyday budgeting", title: "Budget Planner", href: "budget-planner.html",
      desc: "Enter your income, drag sliders for each category, and see what's left over in real time."
    },
    rentbuy: {
      icon: "🏠", badge: "Wealth comparison", title: "Rent vs Buy", href: "rent-vs-buy.html",
      desc: "Which one actually builds more wealth over time — not just which costs less per month."
    },
    college: {
      icon: "🎓", badge: "College savings", title: "529 Calculator", href: "529-calculator.html",
      desc: "Project your 529 balance, compare it to projected college costs, and see what closes the gap."
    },
    debt: {
      icon: "📉", badge: "Paying off debt", title: "Debt Payoff Planner", href: "debt-payoff.html",
      desc: "List what you owe and what you can spare each month, then see the month each debt is gone, and exactly how you get there."
    }
  };

  const pills = document.querySelectorAll(".pill");
  pills.forEach(function (pill) {
    pill.addEventListener("click", function () {
      const t = tools[pill.dataset.tool];
      if (!t) return;
      pills.forEach(function (p) {
        const on = p === pill;
        p.classList.toggle("active", on);
        p.setAttribute("aria-pressed", on ? "true" : "false");
      });
      document.getElementById("previewIcon").textContent = t.icon;
      document.getElementById("previewBadge").textContent = t.badge;
      document.getElementById("previewTitle").textContent = t.title;
      document.getElementById("previewDesc").textContent = t.desc;
      document.getElementById("previewLink").href = t.href;
    });
  });
})();
