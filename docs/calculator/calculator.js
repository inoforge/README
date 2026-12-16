"use strict";

const display = document.getElementById("display");
let currentValue = "0";
let previousValue = "";
let operator = null;
let shouldResetDisplay = false;

function updateDisplay() {
  display.textContent = currentValue;
}

function appendNumber(num) {
  if (shouldResetDisplay) {
    currentValue = num;
    shouldResetDisplay = false;
  } else {
    currentValue = currentValue === "0" ? num : currentValue + num;
  }
  updateDisplay();
}

function appendOperator(op) {
  if (operator !== null && !shouldResetDisplay) {
    calculate();
  }
  if (currentValue === "Error") return;
  previousValue = currentValue;
  operator = op;
  shouldResetDisplay = true;
}

function appendDecimal() {
  if (shouldResetDisplay) {
    currentValue = "0.";
    shouldResetDisplay = false;
  } else if (!currentValue.includes(".")) {
    currentValue += ".";
  }
  updateDisplay();
}

function toggleSign() {
  if (currentValue === "Error") return;
  currentValue = currentValue.startsWith("-")
    ? currentValue.slice(1)
    : "-" + currentValue;
  updateDisplay();
}

function clearDisplay() {
  currentValue = "0";
  previousValue = "";
  operator = null;
  shouldResetDisplay = false;
  updateDisplay();
}

function calculate() {
  if (operator === null || shouldResetDisplay) {
    return;
  }

  let result;
  const prev = parseFloat(previousValue);
  const current = parseFloat(currentValue);

  switch (operator) {
    case "+":
      result = prev + current;
      break;
    case "-":
      result = prev - current;
      break;
    case "*":
      result = prev * current;
      break;
    case "/":
      result = current !== 0 ? prev / current : "Error";
      break;
    default:
      return;
  }

  currentValue = result.toString();
  operator = null;
  shouldResetDisplay = true;
  updateDisplay();
}

document.querySelector(".buttons").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const { digit, operator: operation, action } = button.dataset;
  if (digit !== undefined) appendNumber(digit);
  else if (operation) appendOperator(operation);
  else if (action === "decimal") appendDecimal();
  else if (action === "sign") toggleSign();
  else if (action === "clear") clearDisplay();
  else if (action === "equals") calculate();
});

updateDisplay();
