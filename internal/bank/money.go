package bank

import (
	"math"
	"regexp"
	"strconv"
	"strings"
)

// MaxMoney caps every amount and balance. It keeps the arithmetic far from
// overflow, and every value exact in the browser's floating-point numbers.
const MaxMoney = 1_000_000_000_000

var amountPattern = regexp.MustCompile(`^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)[kKmM]?$`)

// ParseAmount reads a positive amount: a plain number, optionally with comma
// separators, or a decimal with a K or M suffix.
func ParseAmount(s string) (int, error) {
	s = strings.TrimSpace(s)
	if !amountPattern.MatchString(s) {
		return 0, ErrInvalidAmount
	}
	s = strings.ReplaceAll(s, ",", "")

	multiplier := 1.0
	switch s[len(s)-1] {
	case 'm', 'M':
		multiplier = 1_000_000
		s = s[:len(s)-1]
	case 'k', 'K':
		multiplier = 1_000
		s = s[:len(s)-1]
	}

	// The pattern leaves an out-of-range number as the only possible error,
	// for which n is +Inf and caught below.
	n, _ := strconv.ParseFloat(s, 64)
	amount := math.Round(n * multiplier)
	if amount > MaxMoney {
		return 0, ErrTooLarge
	}
	if amount <= 0 {
		return 0, ErrInvalidAmount
	}
	return int(amount), nil
}

// MortgageTotal adds 10% tax and rounds up to the nearest 10,000.
func MortgageTotal(amount int) int {
	withTax := (amount * 11) / 10
	return ((withTax + 9_999) / 10_000) * 10_000
}

// FormatMoney formats an amount with comma separators.
func FormatMoney(n int) string {
	s := strconv.Itoa(n)
	for i := len(s) - 3; i > 0 && s[i-1] != '-'; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}
